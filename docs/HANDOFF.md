# 引き継ぎドキュメント

mimimilli の現状と進行中の作業を、後続のエージェント／セッションが把握するための資料。

## このアプリは何か

DLsite/FANZA 等からダウンロードした音声作品（ASMR・ボイスドラマ等）をローカルで管理・再生する常駐 Web アプリ。タグ／スマートフォルダーベースの検索と、物理フォルダー（ファイラー）の両モードを持つ。`mimimilli.json` を Source of Truth、SQLite を検索キャッシュとする。

名前は3つ使い分けている。アプリ・パッケージ名は `mimimilli`、リポジトリ／ディレクトリ名は旧名の `mimikago` のまま、portless のサービス名は短い URL を保つため `mimi`。いずれも意図的なので揃えようとしないこと。

アーキテクチャは [docs/ARCHITECTURE.md](ARCHITECTURE.md)、決定の経緯は [ADR-0001](adr/0001-typescript-api-server.md) / [ADR-0002](adr/0002-mock-as-fixture-adapter.md)。要件は [docs/requirements-v4.md](requirements-v4.md)。ドキュメント全体の地図は [docs/README.md](README.md)、未完了タスクは Backlog.md CLI（`pnpm backlog task list --plain`）。

## アーキテクチャ

構造・境界・データフロー（Vite proxy / portless の開発時トポロジー含む）は [docs/ARCHITECTURE.md](ARCHITECTURE.md) を参照。HANDOFF 固有の補足:

- fixture アダプタはシナリオ切替（`MIMIMILLI_MOCK_SCENARIO` = default/empty/new-work/identity-conflict/identity-conflict-unregistered/errors/large/scan-review/needs-attention/root-reconfiguration-failed）と**合成メディア**（無音WAV・SVGカバー、Range対応）を持つ。`large` は手書きシード11件 + 決定的生成989件の計1000件で、実ライブラリ規模の見え方を確認する用途

### dev サーバーへの server/src 自動反映

fixture API は Bun サーバー（`bun --watch`）で動く。`server/src`・`shared/src` の変更は watcher による再起動で**次の `/api` リクエストに反映される**。client 側（`src/`）は Vite の HMR。`shared/src` に新しい export を追加すると画面が白くなることがあり、その場合は dev サーバーの再起動が要る。

### CSS レイヤー

`client/src/styles/shell/` 配下 CSS にセレクタを足すときは必ずカスケードレイヤー内に置くこと（レイヤー外の素のセレクタは Tailwind ユーティリティを潰す）。仕組みと規約は [design-system.md](design-system.md) の「クラス命名」節が正。

## 起動・検証コマンド

起動・デバッグの約束事（`pnpm dev` を勝手に実行しない、アクセスは `http://mimi.localhost:1355`、agent-browser は `--session` 必須など）は [AGENTS.md](../AGENTS.md) が正。ここではコマンド一覧だけを持つ。

bun の版は `pnpm-workspace.yaml` の catalog が正。bun を直接打つときは `pnpm exec bun …`（PATH の bun は版が合う保証がなく、`database is locked` で落ちることがある）。lockfile や catalog と node_modules が食い違うと、pnpm のスクリプトは `verifyDepsBeforeRun: error` で止まる。`git pull` のあとは `pnpm install` する。

```bash
# ルートから（fixture 開発）
pnpm dev            # Vite + Bun fixture サーバーを並列起動（large シナリオ=1000件）
pnpm check          # shared/server/client の tsc + oxlint + oxfmt --check（これが通れば typecheck/lint/fmt の DoD を満たす）
pnpm test:related   # 実装中はこれ。変えた範囲（master との merge-base からの差分 + 未コミット・未追跡）だけ流す。client は変更に関係するテスト、server は効く変更があれば全件。--base <ref> で base を変える、--dry-run で対象だけ表示。smoke の spec・harness の変更は流れないので pnpm test:smoke で確かめる
pnpm test           # 集約の直前に1回。フル（server (Bunランナー + node:test API) + client (vitest)）。同じ内容で通過済みなら「通過済み」と出して流さない。フルの検証は全 worktree で1本ずつ。--force で記録を使わずに流す（安定性を測るとき）
pnpm test:server
# server テストは bunfig.toml [test].preload で per-test タイムアウト 30s（ハング検出。Bun既定5sは並列負荷で偽陽性になる）
pnpm test:client
pnpm test:smoke          # Playwright スモークテスト（roleベースの動作確認）。通過済みの扱いと --force は pnpm test と同じ。spec 名などの引数を付ける・--ui・watch のときは、記録と検証のロックは使わない（--ui と watch以外は smoke のロックは取る）
# 記録を介さない生のコマンドは test:run・test:smoke:run（CI はこちら）。仕組みは scripts/verify.mjs・scripts/lib/verifyRecord.mjs のコメントが正
# smokeテストは本番ビルド（client/dist-smoke。globalSetup が毎回ビルドする。ADR-0050）を、worker ごとに MIMIMILLI_MOCK_SCENARIO=new-work（spec で test.use({ fixtureScenario }) すると変更可）の Bun サーバーが静的配信する。`--ui`・watch では src の変更が自動でビルドし直され、再実行で反映される。
# ポートは起動時にOSから空きを確保する（Bun は PORT=0 で bind して起動ログから読む）。常駐 dev server や他 worktree の smoke と衝突しない。本番ビルドなので StrictMode と DEV 限定の検査は smoke では効かない

# fixture シナリオ
pnpm dev:fixture           # 手書きシードの11件のみ
pnpm dev:fixture:new-work
pnpm dev:fixture:identity-conflict   # 単一ファイル形式のID重複
pnpm dev:fixture:empty
pnpm dev:fixture:errors
pnpm dev:fixture:scan-review

# real アダプタ（実SQLite + 実FS）
pnpm dev:real          # API サーバー + client を並行起動
pnpm dev:real:server   # API サーバーのみ => http://api.mimi.localhost:1355（Bun。データルートはMIMIMILLI_DATA_DIRで上書き可）
pnpm dev:real:client   # client のみ。同じworktreeのapi.mimiへ向けて起動
pnpm smoke:real        # 固定のサンプル音声で real 経路を手動スモーク
pnpm db <catalog|user|dlsite-cache> [sqlite3 の引数...]   # 対象DBで sqlite3 を起動。SQL を省くと対話シェル。読み取り専用は -readonly。MIMIMILLI_DATA_DIR / MIMIMILLI_DLSITE_CACHE_DB に従い、worktree では dev:real と同じ worktree 専用のDB
# 二重引用符などを含む複雑なSQLは対話シェルか標準入力（echo "..." | pnpm -s db user）で渡す。結果をパイプするときは pnpm -s

# dev:real:server は scripts/dev-real.mjs 経由で起動する。git worktree add で作った
# linked worktree から起動した場合は、本番データディレクトリを共有しないよう
# MIMIMILLI_DATA_DIR を自動で <本番データルートの親>/mimimilli-worktrees/<basename>-<絶対パスsha256先頭8桁> に設定する
# （例: task-222-88693cac。起動ログの "[dev-real] ..." 行でどのディレクトリが使われたか確認できる）。
# メインの作業ディレクトリでは本番データディレクトリを使う。
# worktreeから本番データを明示的に使いたい場合は MIMIMILLI_DATA_DIR を自分で指定する（最優先される）。

# fixture サーバーを単体起動して curl 確認（合成メディアの検証等）
MIMIMILLI_ADAPTER=fixture PORT=18099 pnpm --filter @mimimilli/server start
```

unit テストの約束:

- client は API を fetch 境界でモックする（`client/tests/helpers/api.ts` の `mockApi`）。応答は shared のスキーマを parse する `client/tests/helpers/builders.ts` で作る。`entities/*/api` などのモジュールを `vi.mock` でも `vi.spyOn` でも差し替えない。止める必要がある応答は、ルートのハンドラーが手動で解放する promise を返す。未モックの fetch はテストを失敗させる（`client/tests/unit/setup.ts`）
- server の HTTP の振る舞いは、`server/tests/helpers/contractHarness.ts` の `defineContract` で fixture と real の両 adapter に同じ期待値を通す。adapter の戻り値を差し替えないと作れない状況だけ fixture ベースのスタブで書く

smokeテストの注意:

- 最終確認は目視で行う方針のため、スクリーンショット比較は行わない。smoke が赤いときは実際の不具合を意味する（見た目のズレでは落ちない設計）。ただし下記のネットワーク変化の注記が付いた失敗は環境起因の可能性がある
- 並列度は `client/tests/smoke/workerCount.ts` の `SMOKE_WORKERS` が正。fixture の可変状態は worker ごとのサーバーに分離され、テストごとにリセットされる。リトライはしない（`playwright.config.ts` の `retries: 0`。リトライで不具合を隠さない）
- smoke は全 worktree・セッションで1本ずつに直列化される。固定ポート（`client/tests/smoke/smokeLock.ts` の `SMOKE_LOCK_PORT`）を bind できたプロセスが実行でき、2本目は「別の smoke が実行中です」と出して待つ。所有者が死ねば OS が解放する。同時に走らせると待ちが超過して落ちることがある。同じ worktree で2本目を起動しない（Playwright が globalSetup の前に outputDir を消すため）。`--ui` と watch はロックを取らない
- WSL2 のミラードネットワークでは eth0 のアドレスが数秒おきに付け直される時間帯があり、その瞬間に Chromium が進行中の通信を `net::ERR_NETWORK_CHANGED` で落とす。`.mll-sidebar` が出ない、読み込みが途中で失敗するといった失敗はこれが原因のことがある。失敗の詳細に「ホストのネットワーク変化」の注記が出ていれば該当し、`ip -ts monitor address` に同時刻の Deleted/再追加が残る。注記は「その可能性がある」という意味で、本物の不具合と重なることもあるので、時間を置いて流し直して確かめる（`client/tests/smoke/networkChange.ts`）
- Codex のサンドボックスは Playwright（Chromium 起動・bun listen）が EPERM で動かないことがあるので、Codex に実装を委譲した場合も smoke の実行は別の環境で行う

## API 契約

すべて `/api` 配下。リクエスト/レスポンスの正典は `shared/src/*.ts` の Zod スキーマ、エンドポイントの一覧は `server/src/routes/` のルートファイル。エラーは `{ error: { code, message } }`（`apiErrorSchema`）。ドメインエラーは `server/src/errors.ts` の `DomainError` を継承して投げ、ルートでは catch しない。HTTP への写像は `app.ts` の onError と `lib/httpError.ts` の `STATUS_BY_CODE` だけが持つ。

| ルートファイル           | 担当                                                                                                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings.ts`            | 設定の取得                                                                                                                                                                                                  |
| `rootReconfiguration.ts` | ルートフォルダーの再設定ワークフロー（[ADR-0029](adr/0029-root-reconfiguration-workflow.md)）                                                                                                               |
| `scan.ts`                | スキャンジョブ（開始・取得・キャンセル・SSE）、候補プール・除外・登録、診断                                                                                                                                 |
| `works.ts`               | 作品の登録・正本編集・タグ編集・しおり・再生準備・resume・聴了（`POST /works/:id/completion`）・登録解除、`/tags`、`/export`                                                                                |
| `dlsite.ts`              | DLsite の取得・適用・取得ジョブ（SSE）（[dlsite.md](dlsite.md)）                                                                                                                                            |
| `tagPrefixes.ts`         | prefix 定義の一覧・追加・変更・削除・並び替え・候補                                                                                                                                                         |
| `smartFolders.ts`        | スマートフォルダーの作成（既定から追加・削除の取り消しを含む）・部分更新・削除・並び替え、作品一覧、件数、グループの値一覧（[ADR-0040](adr/0040-smart-folder-condition-tree.md)）                           |
| `playlists.ts`           | プレイリストの作成・削除の取り消し・名前とピン留めと非表示の変更・削除・並び替え、項目の追加・移動・取り外し、作品を含むプレイリストの数（登録解除の確認用）（[ADR-0053](adr/0053-cross-work-playlist.md)） |
| `fs.ts`                  | 物理 FS ブラウズ（Files モード）                                                                                                                                                                            |
| `media.ts`               | カバー画像・音声・ワークスペースファイルの配信                                                                                                                                                              |

契約上の要点:

- `POST /library/works` は本文 `{ query, group?, sort, seed?, page?, limit?, scanRecord?, scanChange? }` を受け、常にページングエンベロープ `{ items, total, stats }` を返す（page/limit 省略時は page=1, limit=200）。`query` は保存形の検索条件（`LibraryQuery`）で、サーバーが正規化して評価する。`sort` は必須で、`random` には `seed` が要る（サーバーは seed を発行しない）。作品の全件取得・件数・スキャン記録の絞り込みも、空の `query` でこの口を使う。`POST /library/work-ids` は本文 `{ query, group?, sort, seed? }`（page/limit・scanRecord・scanChange は無い）を受け、並びどおりの `{ ids, bookmarkedIds }` を返す
- スマートフォルダーの定義（`GET /smart-folders`）に件数は含めない。件数は `GET /smart-folders/counts`（`Record<id, number>`）で別に取り、作品の状態が変わったときはこちらだけを取り直す。値一覧と「＋タグ」の候補は `POST /library/groups`（本文は `{ query, group?, groupBy, groupSort }`、`groupBy` は `{ kind: "prefix", prefix }`・`{ kind: "tag" }`・`{ kind: "addedYear" }`。応答は `{ items, paths }`）
- 作品の変更系（`PATCH /works/:id`、タグの追加・削除など）は応答に `{ snapshot, projection }` を返す。`PATCH` は `sourceRevision` を要求する
- `POST /scan` は 202 で `{ job }` を即返し（`Location: /api/scan/:id`）、実行中の二重 POST は 409（`active` 付き）。`GET /scan/active` は該当なしのとき 204。進捗は `GET /scan/:id/events` の SSE（[ADR-0030](adr/0030-job-progress-sse-current-state.md)）。`GET /scan/last` は常に200で直近のスキャンの記録（完了時刻・更新済み。未スキャンは完了時刻が null の空）を返し、新規作品・更新済みの作品本体は `POST /library/works` の `scanRecord: "new" | "updated"`（更新済みは `scanChange` で変化の種類を絞れる。`query` は空）から取る。要対応は `GET /scan/diagnostics` の `{ identityConflicts, invalidMetaFiles, unreadablePaths, dataIntegrityWorks, missingWorks }` を保存済みのデータから返す（ID重複は `registeredTitle`・`registeredPath`、データ不整合は `{ workId, title: string | null }`）。未登録候補は `GET /scan/candidates` の `{ scanCompleted, candidates }`（`scanCompleted` が false は起動後まだ候補のスキャンが完了していない状態で、候補は空）から取る
- プレイリストの項目は `ItemRef`（`shared/src/itemRef.ts`）と項目 ID だけを持つ。項目の移動・足す位置は全件の列ではなく `{ itemIds, before }`（この項目の前へ、null は末尾）で送り、別のタブで足した項目を消さない。足すときは catalog に無い参照を弾いて `skippedCount` で返す。取り消しは足す口を通さず、`POST /playlists/restore`（DELETE の応答）と `POST /playlists/:id/items/restore`（remove の応答の `removed`）が catalog を確かめずに日時・項目 ID ごと戻す。作品の登録解除はその作品の項目を `work_states` と同じトランザクションで消す
- `POST /works/:id/resume` は高頻度のため `PATCH /works/:id` と分離している
- 音声は Range(206) 対応。カバーは `?w=128|256|512` でサムネイル（real は webp 化 + ディスクキャッシュ、fixture の SVG は原寸）

メディア URL は client の `entities/work/api.ts` の `getCoverImageUrl`/`getAudioUrl` が組み立てる（`<img src>`/`<audio src>` に直接使える）。

### タグの構造（編集時に注意）

`work.tags` には2種が混在する:

- Annotatedタグ（prefix付き）: `cv/水瀬なずな`、`サークル/月白製作所`、`シリーズ/...`、`カテゴリ/...`。prefix はグループ分けの値一覧の素になる
- フラットタグ: `ASMR`、`癒し系` 等の自由タグ

編集UIでは両方のタグを追加・削除できる。prefix定義で保護されたタグを削除するときだけ確認ダイアログを表示し、確認後は削除できる。prefix定義は保護・ラベル・色・表示優先度を持つユーザー編集可能な設定データであり、特定prefixをコードで分岐しない。

タグは `shared/src/work.ts` の `normalizeTag` で正規化する。Annotatedタグはprefixをtrimして小文字化し、値をtrimする。フラットタグは全体をtrimする。`shared/src/api.ts` の `workSourcePatchSchema` がPATCH契約の入口で正規化を適用する。

作品ページのタグ編集は1タグずつの意図コマンド（`PUT` / `DELETE /api/works/:id/tags/:tag`）で送り、revision を持たない。編集フローと保護確認は `features/work-page/ui/useWorkPageEditor.ts` を参照する。PATCHの `tags` は全置換で、作品の登録（`RegisterWorkDialog`。追加・削除は `entities/work/editableTags.ts`）のように変更後の全タグを送る場面で使う。

## クライアントの状態管理

- **Jotai atom**: API由来でない UI 操作状態。ナビゲーション（後述の AppRoute）、library 表示設定（`features/library/model/atoms.ts` の libraryViewMode（リスト・グリッド）と、スマートフォルダーのダイアログの対象、作品のグリッドの `widgets/work-list/model/workGridAtoms.ts` の workTileSize・workGridLayoutMode。localStorage の key は `mimimilli:libraryTileSize`・`mimimilli:libraryGridLayoutMode`）、player（後述）
- **TanStack Query**: サーバー状態。キーは `client/src/entities/<ドメイン>/queryKeys.ts` のファクトリで一元管理する（`WORK_QUERY_KEYS` / `TAG_QUERY_KEYS` / `SMART_FOLDER_QUERY_KEYS` / `SETTINGS_QUERY_KEYS` / `FILE_SYSTEM_QUERY_KEYS`）。広域 invalidate 用のプレフィックスキーも各ファクトリが持つ
- **ナビゲーションとURL同期**: 画面mode・Libraryのスマートフォルダー/グループの値/検索条件/選択作品・Filesの場所/選択・作品ページID・集中モードの層は `entities/navigation/model/appRouteStore.ts` の AppRoute 1つが正本で、各entityの `navigationAtoms.ts` はそこからの読み取り専用の派生。書き込みは各操作の write atom（次のrouteとpush/replaceを計算する純粋関数＋`navigate`）と履歴からの適用だけ。URLとの同期は `Providers` 直下の `NavigationHistorySync`（汎用の `shared/model/useRouteHistorySync.ts` に codec を渡す）が常時マウントで受け持つ（[ADR-0031](adr/0031-app-route-navigation.md)）。AddressBar の戻る/進む・パンくずも本物
- **ライブラリの URL と検索条件**: `/library/<id>?group=…&work=…` に、保存と違う検索条件のときだけ欄ごとのパラメーターを足す（`kw`＝`formatKeyword` の文字列、`tag`・`not`＝含む・除外のタグかパターン `cv/*` を1つずつ、`added`＝`7d`・`30d-before`・`2024`・`2026-12-01~2026-12-07`、`played`＝`1`・`0`・日数・範囲、`len`＝`20~60`（分）、`fav`・`err`＝`1`・`0`、`ex`＝条件式のルートの子ごとの JSON、`none`＝保存の条件を全部外した状態）。`entities/navigation/model/` の `urlParams.ts`（読み書き。`URLSearchParams` は使わず、`encodeURIComponent` で逃がして `:` と `/` だけ戻し、`+` は空白に読み替えない。group・work・sel も同じ）と `libraryQueryUrl.ts`（`LibraryQuery` との対応）が持つ。読めないパラメーターは外して warn、検証を通らなければ全部外して保存どおり。今の `tags=`・`q=` は読まない。route は `query: LibraryQuery | null`（null は保存どおり）を持ち、定義の検索条件と同じ集合になったら `LibraryRouteSync`（`entities/library/ui/`）が null に戻す。キーワードは条件のモーダルのキーワードの行から書き、パレットの「一覧を絞る」も同じ keyword を置き換える（履歴を1つ積む）。
- **Libraryの今の並びと seed、層**: このページで選んだ並び（`sort`・`groupSort`。null は既定の並び）・引き継いだ並び（`carriedSort`。入り直しで次のビューの解決に使い、表示中のビューの `carryOut` に補正で合わせる）・ランダムの `seed`・集中モードの層は URL に出さず、履歴エントリーの状態（`history.state`）に書く。URL と同じ codec が読み書きし、戻る/進むでも保たれる。最後に使った並び（作品一覧で固定でないもの）だけは localStorage の `mimimilli:libraryLastSort` に残し、起動時の `carriedSort` の初期値にする。seed はクライアントだけが発行し、サイドバーから入り直すたび・並べ直すたびに新しくする。URL と定義の突き合わせは `entities/library/resolveLibraryView.ts` の `resolveLibraryView` が1か所で行い（値一覧・作品一覧のどちらかと、解決済みの並び・固定か・このページで既定から外れているか・次へ渡す並びを返す）、画面・クエリ・パンくず・遷移はその結果だけを読む。作品一覧の query key は解決済みの値だけで決まるので、並びや seed の違いは別のキャッシュになる（[ADR-0041](adr/0041-library-sidebar-shell-navigation.md)）
- **サイドバー**: ライブラリの行はすべてスマートフォルダー（[ADR-0040](adr/0040-smart-folder-condition-tree.md)）。編集の状態での並べ替えは pragmatic-drag-and-drop を使う（[ADR-0042](adr/0042-pragmatic-drag-and-drop.md)）
- **scanのジョブ追跡**: スナップショット・SSE接続・世代管理・終端検知は React 外の純 TS ストア（`entities/scan/model/scanJobStore.ts`）が持つ。`getState`/`subscribe`（状態）と `subscribeEvents`（終端などの一回きりの通知）、`start`/`cancel`/`attach`（サーバー上の実行中ジョブへの後乗り）/`reset`（ローカルの追跡だけを捨てる。サーバー側のジョブには触れない）を持つ。ストアは Jotai store ごとに1つ（`scanJobStoreAtom`）で、操作は Runtime のマウントに依存しない。React からは `useScanJob` の `useStoreSelector` 経由の hook で読む。`ScanRuntime` はイベントをトースト・キャッシュ更新へつなぐだけ
- **DLsite取得ジョブの追跡**: scanと同じ形の純 TS ストア（`entities/dlsite/model/dlsiteJobStore.ts`、`useDlsiteJob`）がSSE接続と現在のジョブ状態を持つ。`DlsiteJobRuntime` がコードの終端を候補一覧・作品キャッシュの更新とエラートーストへつなぐ。未登録タブの行の状態と上のバーの輪は、このストアから読む。候補一覧（`GET /scan/candidates`）はキャッシュ由来の状態（未取得・取得済み・該当なし・失敗）だけを返し、取得中の表示はジョブの状態からだけ出す。サーバー状態は revision が進むものだけ取り込み、行の表示は候補の値とジョブで見た終端の結果のうち revision が大きい方を出す（ジョブの終端で候補一覧は取り直さない）。作品の詳細と一覧の無効化は、終端に達したコードを集め、ジョブの終わりにまとめて行う。終わりを見ないままミラーのジョブが替わったコードは結果不明として、無効化に加えて候補一覧を1回取り直す（[ADR-0038](adr/0038-dlsite-job-state-revision.md)）
- **共通UIコンポーネント**: `client/src/shared/ui/` の `Button` / `IconButton` / `TagCombobox` を使う（CSSクラス直付けボタンは廃止済み。円形トランスポートとトップバー・アドレスバーの道具 `ToolButton` は固有意匠）
- `App.tsx` はランタイム状態も TanStack Query も購読しない。`libraryTotalQuery` やスキャンの記録（`GET /scan/last`、キー `["scan", "last"]`）のような画面固有の購読は、それを使う消費者（`ScanModal` / `TopBar` の `useScanEntryStatus`）が自分で行う。この境界は `.oxlintrc.json` の `**/App.tsx` override で機械的に強制されており、`features/**/model/**` の import は deny-by-default（型モジュールだけ否定 glob で許可。再生サービスの `usePlaybackService` は `entities/player/model` にあるため制限対象外）

## プレイヤーのアーキテクチャ

プレイヤーの UI と audio ランタイムは `client/src/features/player/`、再生状態機械とコマンド層は他 feature からも使うため `client/src/entities/player/model/` に置く。UIは「画面下バー + 右下ポップアップ」（`PlayerDock.tsx` が AnimatePresence で切替）と、バーとポップアップの ⤢ から開く集中モード（カバー全面の層）の構成。作品のトラック一覧やタグはプレイヤーに持たず、作品ページに置く（[ADR-0044](adr/0044-work-page-single-view-inline-edit.md)）。集中モードの開閉は AppRoute の層（履歴エントリーの状態にだけ持ち、URL は下の画面のまま）が正で、開いている間も `PlayerDock` は描画したまま inert にして集中モードの下に隠す。

再生はすべて1本のキューを通る（[ADR-0052](adr/0052-play-queue.md)）。状態遷移は React の外の再生サービスに集約し、画面はサービスのメソッドを呼ぶことと atom を読むことだけをする。model 層の分担（特記のないものは `entities/player/model/`）:

- `playbackIO.ts`: 芯の入出力の型。入力（キューの編集・移動と再生・engine の知らせ・準備の知らせ）、commands（engine への指示 load・play・pause・seek と準備の依頼 `prepareWork`）、events（聞き手向けの出来事 entered・checkpoint・finished・trackFailed・unplayableSkipped・queueChanged）
- `playbackMachine.ts`: 芯の入口。`transition(state, input) → { state, commands, events }` の純関数。入力の種類ごとに下の reducer へ振り分け、最後に準備の台帳の整理・先回りの準備・`queueChanged` をまとめて行う
- `playbackState.ts`: 状態の型。キュー・現在位置（トラック相対の秒）・再生の相・準備の台帳・連続失敗の数・「次に再生」の位置・前のキュー。再生の相は判別共用体 `PlaybackPhase`（empty / parked（読み込まずに待機）/ awaiting（準備待ち。鳴らすか鳴らさないか）/ loading / playing / paused / ended（終端で止まった。再生は頭から鳴らす。シークで位置を動かすと paused へ移り、戻した位置から鳴らす）/ exhausted（鳴らせる項目が無い）/ engineFailed / preparationFailed）で、engine に載っているトラック（`Loaded`）は読み込んだ相だけが持つ。表示の status とエラーは `statusOf`・`errorOf` で相から導く
- `moveDecision.ts`: 移り先を決める純関数 `decideMove`（候補の列と準備の結果から、読み込む／準備を待つ／無い と、飛ばした項目を返す）。`playbackMove.ts` がそれを適用し（`applyMove`）、読み込み・待機・準備の依頼を状態と命令にする
- `queueEditing.ts`（置き換え・復元・挿入・並べ替え・外す・停止・リピート）と `playbackTransport.ts`（移動・再生・シーク・A-B・再試行と、engine の知らせ）と `playbackPreparation.ts`（準備の知らせ）: 入力ごとの reducer。前へは3秒を境に頭へ戻るか前の項目へ移る。「次に再生」の位置は、現在の項目が変わるか、置き換え・復元・並べ替えをしたとき `transition` が忘れる
- `preparationLedger.ts`: 作品ごとの準備の結果（準備中・済み・再生できない・通信エラー）と依頼の番号の台帳。結果と `workChanged`（詳細キャッシュの作品が変わったら準備を捨てる）を受ける reducer と、キューに無い作品の整理を持つ。先回りで準備する作品は `moveDecision.ts` の `prefetchTarget` が移り先の決め方で選ぶ
- `playbackSettings.ts`: 音量・再生速度・左右の入れ替え。状態機械の外に置き、サービスが engine へ当てて `subscribeSettings` で保存・表示へ知らせる
- `queue.ts`: キューの項目（作品のトラック・Files のファイル）と、置き換え・挿入（直後・末尾・指定の項目の前）・並べ替えの純関数。項目の型（作品まるごとの印 `WholeMark`、表示の控え `TrackLabel`）もここに置く。`label` は表示の控え（題・作品名・番号・長さ・カバーの版）。展開した作品からの計画（`planWholeWork`。頭から・続きから・指定トラックから。`startedFrom` を印に付ける）、単独のトラック（`singleTrackEntry`）、Files の項目（`fileEntries`）、作品ページのトラック行の行き先（`trackRowTarget`。同じまとまりにあればそこへ移るだけ）。リピートはキューの `repeat`（off / track / queue）
- `entryResolution.ts`: 項目を準備の結果から鳴らせるトラックに解決する。トラック区間とファイル絶対時間の変換もここ
- `recordPolicy.ts`: 出来事から server へ書く記録（最後に聴いた日時・続きから・聴了）を決める純関数。続きからは作品まるごとの項目だけ、聴了は先頭か続きから始めたまとまりの最後のトラックを自然に聴き終えたときだけ
- `playbackService.ts`: 芯を駆動する React 非依存のサービス（タブに1つ）。入力は1本の列に積み、処理中に来た入力は今の入力を終えてから順に処理する（入れ子の dispatch をしない）。コマンドや聞き手の1つが例外を出しても `reportError` して残りを流す。生の入力は公開せず、画面はメソッドだけを呼ぶ。engine は最初の読み込みで作る。鳴らしている間は5秒ごとに続きからの出来事を出す。キューへ入れる入口は `enqueue(request)` の1本（下の `queueRequest.ts`）。作品は `POST /works/expansion` で100件ごとにまとめて展開し（1回15秒まで）、押した順に入れる。入れられない作品とトラックの項目（失敗した回を含む）は飛ばして数を返し、1つも入らなければ `NothingEnqueuedError` で reject する（置き換えでも今のキューを保つ）。置き換え・停止・前のキューに戻す・`reset` は展開待ちの追加を捨てて裏の取得も止め、`jumpTo` は展開待ちの置き換えだけを捨ててその取得を止める。準備は状態機械に任せ、入口は待たない。ほかに `flush` / `flushRecords`（今の位置を書き、聞き手の書き込みが終わるまで待つ）など
- `queueRequest.ts`: 入口の要求の型（何を入れるか: 作品まるごと（variantId を指定できる）・単独のトラック・ファイルの項目が混ざってよい列／どこへ: 置き換えなら何番目の項目から始めるか（`startAt`。作品の項目を続きから・トラックから始めるなら `startWorkAt`）・足すなら場所）と、要求から展開の頼み方を決める `planExpansion`（作品の項目は同じ作品と構成の選び方の組を1つに、トラックの項目は作品ごとにトラック ID の集合1つにまとめ、項目ごとに使う展開の位置を持つ）、その計画と展開の結果から項目の順に列を組む `buildEntries`（始める項目が入らなければ、そのあとで最初に入った項目から始める）。構成の選び方と展開の結果の形は shared の `playQueue.ts`（`chooseVariant`・`toWorkExpansion`・展開の API の schema）で server と共有する
- `playbackRecorder.ts`: 出来事の聞き手で、書き込みに出来事の時刻 `at`（同じタブの中では前の出来事より必ず後）を付け、1件ずつ互いを待たずに server へ送る。server が `at` で新旧を決めるので（ADR-0052 の記録の節）、二重に送っても順が入れ替わってもよく、順番を守る仕掛けは持たない。失敗した書き込みは間を空けて送り直し（回数の上限に達したら `reportError` して捨てる。4xx は送り直さず捨て、404・409 以外は `reportError` する）、送り直しを待つ間に同じ作品・種類の新しい書き込みが来たら古いほうは捨てる。1件の送信には上限時間（書き込みごとの AbortController）があり、`drain`（`flushRecords` の待ち）にも上限があって、超えたら残りを持ったまま解決する。書き込み（`app/model/playbackRecords.ts` の `createRecordWriter`）は成功のあとのキャッシュへの反映を返し、記録係はその書き込みをまだ持っているときだけ反映する。反映は server が応答で返した残った値を入れ、応答の順が入れ替わっても戻らないよう、入れた続きからの `resumeRecordedAt` を作品ごとに覚えて古い応答を捨てる。pagehide では appPlayback が `service.flush("pagehide")` のあと `flushOnPageHide()` を呼び、記録係は送信中のものを止めてから、それも含めて持っている書き込みを全部 `keepalive` の fetch で送る。root 再設定の `reset` で送信中を止め、未送信を捨てる（定数は `playbackRecorder.ts`、deps で差し替えられる）
- `playbackMediaSession.ts`: OS のメディアキー・通知（Media Session API）を出来事の聞き手として設定する。前へ・次へはサービスの `previous` / `next` を呼ぶ
- `app/model/appPlayback.ts`: サービスの組み立て（app 層）。engine・準備 API とキャッシュ更新・記録係・MediaSession・設定の保存・atom への写し・作品の変更の監視・pagehide をつなぐ。モジュールを評価したときに1つだけ作る（描画中に作らないので、StrictMode でも二重にならず、描画中に store へ書かない）。開発中に評価し直されたら、`import.meta.hot.data` に控えた前の組み立てを畳む（続きからを書き、購読・listener を外し、音を止める。Vite は境界でない module の `hot.dispose` を呼ばないため）。Jotai の store は player と関係ない `app/model/appStore.ts` に置き、評価し直しで UI の状態が消えないようにする。記録の書き込みとキャッシュ反映、MediaSession のメタデータは `app/model/playbackRecords.ts`。root 再設定の前は `flushRecords` のあと `reset`（キューを空にし、前のキューの控えと取得待ちの追加も捨てる）する
- `playQueueStorage.ts`: キューの保存係（聞き手）と読み込み。sessionStorage の `mimimilli:playQueueList`（版・作品・まとまり・行・リピート。行は作品とまとまりを番号で指す。`encodeQueueList`／`decodeQueueList` が `QueueEntry` との変換。変わったときだけ）と `mimimilli:playQueuePosition`（現在位置の ID・秒・保存日時。再生中の秒は5秒に1回、一時停止・項目の移動・pagehide は即座）。起動時に zod で検査して `service.restore` で一時停止に戻し、版か形が合わなければ両キーを捨てる。列の書き込みに失敗したら両キーを、位置の書き込みに失敗したら位置のキーだけを消し、`reportError` で知らせる（容量超過は1回だけ）。復元は記録を書かない
- `app/model/bindPlayerAtoms.ts` と `playerCoreProjection.ts`・`playerQueueProjection.ts`: サービスの状態を表示の atom へ写す唯一の場所。`playerQueueAtom` はキューの一覧用（列・現在位置・再生できない行とその理由・準備で長さが分かった行の長さ（どちらも準備の結果から引く）・前のキューに戻せるか。位置の更新では変わらない）。詳細キャッシュには依らず、項目の ID・label の控え・前後へ移れるか（`nowPlaying.ts` の `selectNavigation`、1か所）・次の項目の作品だけを写す
- `nowPlaying.ts`: 「いま再生中」の selector（`selectNowPlaying`）。項目の控えに、詳細キャッシュ（`["work", id]`）から引いた作品・トラックを重ねる。キャッシュに無い間は label。React は `features/player/model/useNowPlaying.ts`（キャッシュに無いときだけ取りに行き、今の項目と次の項目の作品だけを先に入れる）、MediaSession は `describeEntry` が queryClient から読む。作品のコピーは atom に持たない
- `atoms.ts`（他 feature からも読むため entity 層に置く）:
  - `playerCoreAtom`（低頻度 state。位置だけの更新では差し替えない）と、そこからの派生（`playingWorkIdAtom`・`playingTrackIdAtom` ほか）
  - `playerCurrentTimeAtom` / `playerDurationAtom`（**高頻度**。`usePlaybackProgress` を介して **バー・ポップアップ・集中モードのシークの leaf（`BarSeekStrip` / `PopupSeek` / `FocusSeek`）と、再生オプションの `CurrentTime` だけが subscribe**する。親コンポーネント（BarContent / PopupContent / FocusMode）や App.tsx は subscribe しないので再生中に上位が再レンダリングされない — この分離は**維持必須**）
- `PlaybackServiceProvider.tsx`: React から画面向けの操作 `PlaybackControls`（`playbackService.ts`）を取る `usePlaybackService()`（`reset`・`flushRecords` は root 再設定の配線だけが使う `usePlaybackLifecycle()`。app 層以外からの import は lint が止める）。状態の購読・復元・作品の変更・flush・記録の聞き手の登録・破棄を足した `PlaybackService` 全体は、組み立て（`app/model/appPlayback.ts`）と、聞き手・写しの関数だけが持つ
- `usePlayWork.ts`: 作品を鳴らし始める画面の入口（`playWork` / `resumeWork` / `playTrack` / `enqueueRefs(refs, at)` / Files の `playFiles`）。どれも `enqueue` の要求を組むだけで、鳴らせない作品の再生は頼まない。キューへの追加の通知は `useEnqueueRequest.ts` が出す。入れられなかった項目があれば「N件はキューに入れられませんでした」、展開が通信で失敗したら再生か追加かで分けたトーストを出す（root 再設定中のエラーは除く）
- `playerPlaybackPrefs.ts`: 音量・再生速度・左右の入れ替えを、サービスの設定の購読口から localStorage に保存する
- `audioEngine.ts`: 低レベル。`new Audio()`（DOM外）。load/play/pause/seek/setVolume/setPlaybackRate/setChannelSwap、timeupdate/durationchange/ended/ready（メタデータ読み込みと初回シーク後）コールバック。終端由来の pause は通知せず ended に一本化する
- `features/player/model/usePlaybackToasts.ts`: 読み込めずに飛ばしたトラックと、再生できない項目を飛ばしたことのトースト。`<PlayerRuntime />` がショートカットと一緒に持つ
- キューのパネル: model は `features/player/model/queuePanel.ts`（開閉・Q・フォーカス）・`queueList.ts`（見出しのまとまり）・`queueEntryView.ts`（行の表示と灰色の理由。番号は label から、長さは準備の結果があればそれ・無ければ label、題は詳細キャッシュがあれば差し替える）・`useCachedTitles.ts`（作品のクエリだけを購読し、作品ごとの題を引く）・`useQueuePanelDismiss.ts`（外側クリックと、dismissable layer に載せた Esc。押しても閉じない場所は `data-queue-keep-open` の名乗りで判定。閉じたクリックは先へ通し、`layerDom.ts` の `markDismissClick` で印を残す。集中モードの面は `isDismissClick` なら再生を切り替えない）、見た目は `features/player/ui/queue/`（見た目は design-system.md）
- `features/player/model/playerPresentationAtoms.ts`: プレイヤーの表示状態（localStorage 永続）。`playerUiModeAtom`（bar⇄popup）
- 集中モードの間は `AppShell` が TopBar/AddressBar/サイドバー/本文と、バー・ポップアップ（`PlayerDock`）を inert 化し、フォーカスを集中モードの面へ移す。閉じたら開いたボタンへ戻す（Esc は集中モードだけを閉じる）
- `ui/PlayerDock.tsx`: バー⇄ポップアップの外枠・切替。集中モードの間も描画したまま
- `ui/BarContent.tsx`（画面下バー）: カバー / トラック名・作品名（作品ページへ）/ 前・再生切替・次 / ポップアップへ / 集中モードへ / 再生を終える + バー下辺に貼り付くシークバー（`BarSeekStrip`。時間表示なし）。バークリックでポップアップへ
- `ui/PopupContent.tsx`（右下ポップアップ）: 作品ページへ・バーへ・集中モードへ / 大カバー / シーク（`PopupSeek`）/ 前・次・リピート（オフ → 1トラック → キュー全体）/ ±10秒 / 倍速 / 音量 / 再生オプション
- `ui/PlaybackOptionsMenu.tsx`: 再生オプションのメニュー（A-Bリピートの A・B の設定と解除、左右の入れ替え）。A を設定する前は今の位置を出す `CurrentTime` だけが高頻度 atom を読む
- `ui/AbRepeatMarks.tsx`: A-B リピートの区間と A・B の印。バーとポップアップのシークで共用
- `ui/FocusMode.tsx`（集中モードの層）: 開閉・Esc・フォーカスの移し戻し・再生していないのに開いていたときの外し方（閉じるときと同じく履歴を1件戻り、戻り先が無ければ置き換えで層を外す）を持つ。中身はビューポート全面のカバーと、シーク（`ui/FocusSeek.tsx`。その上に再生エラーの通知）・ミニコントロール（`ui/FocusMiniControls.tsx`）。マウスが止まったら操作を隠す判定は `model/useFocusIdle.ts`
- `ui/useSeekDrag.ts`: シーク操作の共通フック（バー・ポップアップ・集中モードで共用）

### ⚠ 自動検証の限界（音声）

smoke は Chromium を `--disable-audio-output` で起動するので、再生クロックは実時間で進む（定数は `client/tests/smoke/browserArgs.ts`）。

agent-browser や手元の Chrome など、実デバイスへ音声を出力する自動環境では、再生クロックが数秒〜十数秒止まることがある（audio の currentTime 自体が進まず、アプリの store は追従している）。原因は実音声出力の経路で、Chromium 側か WSLg 側のシンクかは未切り分け。アプリの再生制御ではない。

再生位置を自動で確認するテストは、シークキーで位置を進めるなど、再生クロックに頼らない形にする。実時間の再生・シークの手触りは、実ブラウザ（Chrome で `mimi.localhost:1355`）で人が確認する。

## 開発上のルール

Git・実装方針・デバッグ方法・タスク管理の共通ルールは [AGENTS.md](../AGENTS.md) が正（ここには重複させない）。HANDOFF 固有の補足だけ挙げる:

- コミットはユーザー指示があるまでしない（監督がレビュー後にまとめる）
- デザイントークンの正は `client/src/styles/tokens.css`（規約は [docs/design-system.md](design-system.md)）
- ドキュメント全体の地図は [docs/README.md](README.md) を参照
