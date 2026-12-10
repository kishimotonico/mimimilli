# ADR-0051: 作品内のトラック構成を variant（バージョン）に改名する

- ステータス: 承認
- 日付: 2026-12-11
- 関連: [ADR-0008](0008-persistence-topology-query-ownership-playback-ids.md)（Playlist・Track の ID、resume v2）、[ADR-0017](0017-meta-source-projection-and-work-identity.md)（ID は作品の中だけで一意）、[ADR-0021](0021-custom-sqlite-migration-executor.md)・[ADR-0023](0023-in-place-migration-simplification.md)（migration の適用）、[ADR-0052](0052-play-queue.md)（再生キュー）、backlog doc-18、DRAFT-81、DRAFT-93

## 文脈

1作品の中の音声の組み合わせ（mp3 と wav、SE 有りと無しなど）を、コードでは `Playlist` と呼んでいる。shared の型、mimimilli.json の `playlists`・`defaultPlaylistId`、catalog の `playlists` 表、user DB の `resume_playlist_id`、client の `playlistId` まで同じ語を使う。

これから作る「プレイリスト」は、ユーザーが保存する作品横断の一覧で、user DB に表を持つ。catalog と user は同じ接続に ATTACH されている（ADR-0008）ので、同じ名前の表が `main` と `user` に並び、SQL もコードもどちらを指すか読み取れなくなる。UI では作品横断の一覧を「プレイリスト」と呼びたいので、名前を変えるのは作品内の構成のほうになる。

既定の構成を選ぶ処理も揃っていない。shared の `selectDefaultPlaylist` があるのに、server の `scanRegister.ts`（`totalDurationFromResolved`）、client の `usePlayWork.ts`・`resolveResume.ts`・`useWorkPlayback.ts`、fixture の `playback.ts` が「ID が一致する構成、無ければ先頭」を手で書いている。ID が見つからないときの結果が `selectDefaultPlaylist`（null）と違う。

## 決定

### 語

- コードの名前は `variant`。`version` はカバーの `coverVersion` などと紛らわしいので使わない
- 画面の語は「バージョン」。販売ページの「SE無しバージョン」と同じ言い方にする。今は画面に出す場所が無く、出すのはバージョンを切り替える UI を作るとき
- 「プレイリスト」は、これから作る作品横断の一覧だけを指す

### 改名の範囲

機能は変えず、名前だけを一度に変える。

| 場所                            | 今                                                                            | 改名後                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| shared の型・スキーマ           | `Playlist`・`ResolvedPlaylist`・`playlistSchema`・`refinePlaylistCollection`  | `Variant`・`ResolvedVariant`・`variantSchema`・`refineVariantCollection` |
| shared の関数                   | `selectDefaultPlaylist`                                                       | `selectDefaultVariant`                                                   |
| `Work`・`MetaFile` のフィールド | `playlists`・`defaultPlaylistId`                                              | `variants`・`defaultVariantId`                                           |
| resume の本文（API・型）        | `{ playlistId, trackId, offsetSec }`                                          | `{ variantId, trackId, offsetSec }`                                      |
| mimimilli.json のキー           | `playlists`・`defaultPlaylistId`                                              | `variants`・`defaultVariantId`                                           |
| catalog の表と列                | `playlists`、`tracks.playlist_id`、`works.default_playlist_id`                | `variants`、`tracks.variant_id`、`works.default_variant_id`              |
| user DB の列                    | `work_states.resume_playlist_id`                                              | `work_states.resume_variant_id`                                          |
| client                          | `PlaybackItem.playlistId`・`LoadedTrack.playlistId`・`currentPlaylistId` など | `variantId`                                                              |
| server の関数・変数             | `defaultPlaylistOf`・`resolvePlaylistDurations` など                          | `defaultVariantOf`・`resolveVariantDurations` など                       |

fixture のデータ、テスト、テストの名前も同じに変える。旧名の別名（型の alias、旧キーの読み替え）は置かない。

### mimimilli.json の `variants` と `defaultVariantId` は省略できない

今の `playlists` は省略すると `[]` になる。キーだけを変えると、移行していないファイルは `playlists` を知らないキーとして読み流し、トラックが0の作品として投影される。間違いに気づけないので、`variants` と `defaultVariantId` を必須のキーにする（`defaultVariantId` の値は今と同じく null を許す）。移行していないファイルは「メタファイル不正」として作品に出る。スキャンが作る下書きは、もともと両方のキーを書いている。

`formatVersion` は 1 のままにする。古い形を読む処理を持たないので、版を分けても読み分ける先が無い。

### 既定の構成を選ぶ処理は `selectDefaultVariant` 1つにする

- 意味は今の `selectDefaultPlaylist` のまま。構成が0なら null、`defaultVariantId` があればその構成（見つからなければ null）、null なら先頭
- server の `scanRegister.ts`・`workRowMapping.ts`、client の `usePlayWork.ts`・`resolveResume.ts`・`useWorkPlayback.ts`、fixture の `playback.ts` の手書きをこの関数の呼び出しに置き換える。手書きが「見つからなければ先頭」に落としていた分は、スキーマが ID の不一致を弾くので正しいデータでは差が出ない
- 作品まるごとをトラックの列に展開する処理（ADR-0052）も、この関数で構成を選ぶ

### DB

- catalog と user のどちらも、forward migration を in-place で当てる（ADR-0021・ADR-0023）。表と列は `ALTER TABLE … RENAME` で改名し、値はそのまま残す。起動時の pre-migration バックアップもいつもどおり取られる
- catalog はファイルから作り直せる投影なので、困ったときは今までどおり catalog を消して full scan で作り直せる（ADR-0023「user DB単独復元時のcatalog整合」の手順2と同じ）
- user DB の `resume_variant_id` は改名だけで、値は変えない。構成の ID はそのままなので、続きからはそのままつながる

### ユーザーが持っている mimimilli.json の移行

互換の処理は書かないので、更新の前にユーザーが手で書き換える。キーの名前だけを変え、値と並び順は変えない。server を止めてから行い、書き換えたあとの最初のスキャンで作品が投影し直される（ファイルの中身が変わるので `source_revision` が変わる）。

作品フォルダーの `mimimilli.json` と、単体ファイル作品の `<名前>.mimimilli.json` の両方が対象になる。書き換えのフィルターを1つのファイルに置き、Linux と Windows で同じものを使う。

```jq
with_entries(.key |= ({"playlists": "variants", "defaultPlaylistId": "defaultVariantId"}[.] // .))
```

Linux（WSL を含む）:

```sh
ROOT=/path/to/library   # ライブラリの root
FILTER=$(mktemp)
printf '%s\n' 'with_entries(.key |= ({"playlists": "variants", "defaultPlaylistId": "defaultVariantId"}[.] // .))' > "$FILTER"
find "$ROOT" -type f \( -name 'mimimilli.json' -o -name '*.mimimilli.json' \) -print0 |
  while IFS= read -r -d '' f; do
    jq --indent 2 -f "$FILTER" "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  done
# 残っていないことを確かめる（何も出なければよい）
rg -l --glob 'mimimilli.json' --glob '*.mimimilli.json' '"(playlists|defaultPlaylistId)"' "$ROOT"
```

Windows（PowerShell 7 と jq。jq は `winget install jqlang.jq` で入る）:

```powershell
$root = "D:\path\to\library"   # ライブラリの root
$filter = Join-Path $env:TEMP "variant-rename.jq"
Set-Content -LiteralPath $filter -Encoding utf8NoBOM -Value 'with_entries(.key |= ({"playlists": "variants", "defaultPlaylistId": "defaultVariantId"}[.] // .))'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-ChildItem -LiteralPath $root -Recurse -File |
  Where-Object { $_.Name -eq 'mimimilli.json' -or $_.Name -like '*.mimimilli.json' } |
  ForEach-Object {
    $json = (jq --indent 2 -f $filter $_.FullName) -join "`n"
    if ($LASTEXITCODE -ne 0) { throw "jq failed: $($_.FullName)" }
    [System.IO.File]::WriteAllText($_.FullName, $json + "`n", [System.Text.UTF8Encoding]::new($false))
  }
# 残っていないことを確かめる（何も出なければよい）
Get-ChildItem -LiteralPath $root -Recurse -File |
  Where-Object { $_.Name -eq 'mimimilli.json' -or $_.Name -like '*.mimimilli.json' } |
  Select-String -Pattern '"(playlists|defaultPlaylistId)"' -List | Select-Object Path
```

jq の出力は server が書く形（2字下げ、末尾に改行1つ）と同じになる。書き換えに失敗したファイルや、更新のあとに書き換えたファイルは、スキャンで「メタファイル不正」に出るので、上のコマンドを当て直してスキャンし直す。

## 帰結

- 作品横断の「プレイリスト」を、表・型・API・画面のどこでも衝突なく `playlist` と呼べる
- 既定の構成を選ぶ規則が1か所になり、client と server で結果が食い違う余地がなくなる
- ユーザーは更新の前に mimimilli.json を書き換える必要がある。忘れた作品は「メタファイル不正」として見え、黙ってトラックが消えることはない
- 外部のツールや手で書いた mimimilli.json も、新しいキー名で書くことになる
- 文書の「プレイリスト」（作品内の構成の意味）は実装のタスクで書き換える。`docs/requirements-v4.md`（3.2 の例、3.4、スキャン、トラックモード、レジュームの節）と `docs/HANDOFF.md` は、作品内の構成を「バージョン」、キーを `variants`・`defaultVariantId` にする。requirements-v4 の将来機能にある作品横断の「プレイリスト」はそのまま残す
- この ADR より前の ADR（0008・0017・0032 など）にある `Playlist`・`playlists`・`defaultPlaylistId` は書き換えない。そこでの「Playlist」は、この ADR の variant と読む
