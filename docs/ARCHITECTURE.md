# アーキテクチャ

本書は mimimilli の現在の構造と境界を実装ベースで説明する。開発手順・落とし穴は [HANDOFF.md](HANDOFF.md)、設計判断の経緯は [ADR-0001](adr/0001-typescript-api-server.md) / [ADR-0002](adr/0002-mock-as-fixture-adapter.md)、機能・UX 要件は [requirements-v4.md](requirements-v4.md)、未完了タスクは Backlog.md CLI（`pnpm backlog task list --plain`）を参照。

## 全体像

React 19 の SPA（`client/`）と Hono の API サーバー（`server/`）を、Zod で定義した共有契約（`shared/`）でつなぐ構成。

```text
Browser (React 19 SPA)
  │  fetch (/api/*)
  ▼
routes/        … HTTP・バリデーションだけの薄い層
  │
  ▼
core/          … 純粋なドメインロジック（検索・集計・評価）
  │
  ▼
adapters/      … データの出どころを差し替える境界
  ├─ real:     SQLite + 実ファイルシステム
  └─ fixture:  インメモリの開発データ
```

決定の経緯は [ADR-0001](adr/0001-typescript-api-server.md)（TypeScript での新規開発）と [ADR-0002](adr/0002-mock-as-fixture-adapter.md)（モックの fixture アダプタ化）を参照。

## パッケージ構成

pnpm workspace のモノレポで、`client/` / `server/` / `shared/` の3パッケージからなる。

- `client/`: 層構成（`app` → `features` → `widgets` → `entities` → `shared`）の React SPA。`features` は画面単位（FSD の pages に近い）で、複数の画面から使う UI の部品は `widgets` に置く
- `server/`: `routes/`（HTTP層）・`core/`（ドメイン層）・`adapters/`（データ層）
- `shared/`: API 契約（Zod スキーマ + 型）と `mimimilli.json` スキーマの正典。`client` / `server` / fixture アダプタが同じ型を参照する

## レイヤ境界の機械的検証

依存方向は `scripts/layer-boundary-rules.mjs` を正として固定する。`pnpm check` に含まれる。

- 境界スクリプト（`scripts/check-layer-boundaries.mjs`）は相対 import を解決して検査する（動的 import を含む）
- oxlint の `no-restricted-imports` overrides は同じ定義から生成する（`node scripts/sync-oxlint-layer-overrides.mjs`）。feature・widget の slice を追加したらこのコマンドで `.oxlintrc.json` を更新する
- App.tsx の Jotai read API 制限など、レイヤー境界以外のルールは手書きのまま `.oxlintrc.json` に残す

**client**:

- 依存は下向きだけ（`shared` ← `entities` ← `widgets` ← `features` ← `app`）。上の層への import は禁止
- `features` 同士、`widgets` 同士の sibling import 禁止（slice は直下のディレクトリ）。複数の feature・widget で共有する state・操作は `shared/model/` か `entities/` へ引き上げる
- `widgets` は複数の feature が使う、状態を持つ UI の部品（`widgets/work-list`: 作品の行・タイル・右クリックメニュー・ドラッグ元・一括操作・グリッド表示設定、`widgets/work-detail`: 作品のカバー・再生・タグ・トラック・ブックマーク）。どの画面の部品かという文脈は持たず、props と entities の state（選択・画面 mode・player など）で動く。たとえば一括操作のトーストは、ライブラリ画面を離れると app mode を見て取り下げる。作品の選択は `entities/library` の route に載る選択をそのまま使う。サイドバーの外枠は `shared/ui/sidebar` の `SidebarShell` で、中身の節は feature が持ち、`app` が組み合わせて渡す（[ADR-0048](adr/0048-widgets-layer-work-ui.md)）
- ナビゲーション状態は `entities/navigation` の AppRoute 1つを正本にし、書き込みは `navigate` とブラウザー履歴からの適用に限る。URL同期は `shared/model/useRouteHistorySync.ts` の項目を知らない汎用コードが行う（[ADR-0031](adr/0031-app-route-navigation.md)）。Libraryの今の並び・seed・層は URL ではなく履歴エントリーの状態に書き、URL と定義の突き合わせは `entities/library/resolveLibraryView.ts` の `resolveLibraryView` が1か所で行う（[ADR-0041](adr/0041-library-sidebar-shell-navigation.md)）
- 作品を変更する操作は `entities/work/model/workMutations.ts` の hook（React 外は `workCacheUpdates.ts` の関数）を経由し、成功後の必須キャッシュ更新はそこが持つ。画面は選択解除・遷移・表示最適化だけを受け持つ（[ADR-0028](adr/0028-work-management-mutation-ownership.md)）

**server**:

- `routes/` → `adapters/`（`real` / `fixture` 含む）の直接 import 禁止。HTTP 層は `server/src/adapter/` の `DataAdapter` 境界を経由する
- `adapters/` → `routes/` 禁止
- `core/` → `routes/` / `adapters/` 禁止
- `adapters/fixture/` ↔ `adapters/real/` の相互 import 禁止

oxlint の `overrides[].files` は `**/…` 形式で書く（複数セグメントの相対パスは一致せず silent に無効化される）。同じ `files` glob に当てはまる override は後勝ちになるため、1ファイルへ効かせる禁止則は1エントリにまとめる。

## サーバー内部の境界

サーバー内部は3層に分かれるが、過剰なレイヤリングは避ける方針で、各層の責務は最小限にとどめている。

- `routes/`（`server/src/routes/`）: HTTP とバリデーションだけを担う薄い層。ドメインロジックは持たない
- `core/`（`server/src/core/`）: 純粋関数によるドメイン処理（条件の木の評価・値一覧の集計・検証規則・登録ガードなど）。構成物はディレクトリを正とする。fixture アダプタはインメモリ配列をこれらの関数に渡して検索・集計し、検証規則・登録ガード系は real/fixture 両アダプタが共有する。fixture 固有の判定・real 固有のSQL判定という分岐を作らない
- real アダプタの作品一覧・値一覧・件数は、保存形の検索条件 `LibraryQuery`（[ADR-0049](adr/0049-library-query-record-and-filter-bar.md)）を条件の木にして `compileCondition`（`conditionSql.ts`）で SQL にして評価する。`WorkQueryRepository` の `queryWorksByCondition()` が catalog に user を ATTACH した JOIN で件数とページを同じ絞り込み集合から求め（ADR-0008）、`groupWorksByCondition()` が値ごとの件数・総時間・代表カバーを、`countByConditions()` が条件ごとの件数を数える。SQL フラグメントは `workQuerySql.ts` に集約する。日本語ソートキー（`japaneseSortKey`）は書き込み時に列へ事前計算する。fixture は同じ条件の木を core の `createMatcher`（`core/condition.ts`）で評価する。両者の結果が一致することは `server/tests/real/conditionContract.test.ts` の同値性契約テストで担保する。route（`routes/library.ts`）は本文の検索条件（定義・チップ・検索語を client が合成して正規化済み）とグループの値から条件の木を組み、基準時刻を1リクエストにつき1回作ってアダプタへ渡すだけで、検索規則を持たない。random の seed はクライアントが送り、サーバーは発行しない。ランダム順は seed と作品 ID から `randomOrderKey`（`core/randomOrder.ts`）が決める 32bit のキーで並べ、real は絞り込み後の ID だけをアプリ側でこのキーで並べてからページ分の行を読む（fixture と同じ関数を共有する）。戻り値は `WorksPage`（ページングエンベロープ）である。カバーの版（元ファイルの size・mtime の列から導く）と保存値の不整合（`integrity_error`）は投影の公開時に catalog の列へ書き、閲覧ではファイルを見ない。不整合の作品は `WORKS_QUERY_FROM` で一覧・件数・値一覧から同じように外れる（[ADR-0047](adr/0047-cover-version-and-integrity-from-projection-columns.md)）
- `adapters/`（`server/src/adapters/`）: `DataAdapter` インターフェース（`server/src/adapter/index.ts`）でデータの出どころ（real | fixture）だけを差し替える。ルーターとドメインロジックは1系統のみ
- プロセス内状態を持つアプリケーションサービス（`ScanJobManager` / `DlsiteJobManager` / `RootReconfigurationWorkflow`）は `server/src/` 直下に置き、`app.ts` が生成してルートと配線する。状態遷移や順序はサービスが持ち、I/Oは `DataAdapter` 経由で real/fixture 共通に行う

新機能は `shared` → fixture アダプタ → real アダプタの順に実装を揃える（fixture が先行してよい）。

## データモデルと永続化

- `mimimilli.json` が Source of Truth。タイトル・タグなどの作品メタデータはここに保持する
- SQLiteは `bun:sqlite` + Drizzleを使い、`catalog.sqlite` と `user.sqlite` に分ける。catalogには作品メタ・走査状態・派生キャッシュ、userには設定・プリセット・スマートフォルダー・ブックマーク・レジューム・最終再生を置く
- DLsite取得キャッシュだけは独立ファイル `dlsite-cache.sqlite`（`DlsiteCache`）に分ける。外部サイトのHTML・カバー画像が中身で、catalogからは計算し直せず寿命も無関係なため。自前DDLで作りmigration executorの対象外なので、スキーマを変えたらファイルごと作り直す（[ADR-0008](adr/0008-persistence-topology-query-ownership-playback-ids.md)、運用は [dlsite.md](dlsite.md)）
- catalog接続をmainとしてuser DBを `user` でATTACHし、作品とuser状態をJOINして読む。DB間外部キーとcascade deleteは使わない
- 作品ページのトラック尺は、音声ファイルの size/mtime と `audio_probe_cache` を照合し、不一致なら再プローブする（`workProbe.ts`）。`GET /works/:id` は読み取り専用で `catalog.total_duration_sec` を変更しない。総時間の公開はスキャンと `POST /works/:id/playback-preparation`（再生準備。live probe を行う）に限る（`workRefresh.ts`）。キューへ入れるときの `POST /works/expansion` は catalog だけを読み、probe しない。一覧の `totalDurationSec` ソート・表示はこの保存列を読む
- UI からの編集は作品ページで1操作ごとに、revision付きで `mimimilli.json` へ即時に書き戻す（取り消しは操作前の値を同じ手順で書き戻す。[ADR-0044](adr/0044-work-page-single-view-inline-edit.md)）。catalogへの反映（投影）はその後段で、未反映は単作品の再投影で回復する（[ADR-0025](adr/0025-source-mutation-projection-read-separation.md)）
- スキーマの正本は `catalogSchema.ts` / `userSchema.ts` のDrizzle定義。`pnpm --filter @mimimilli/server db:generate` で生成したSQLを、起動時に自前のmigration executor（`sqliteMigrationExecutor.ts`、[ADR-0021](adr/0021-custom-sqlite-migration-executor.md)）で適用する。catalog / user とも、pre-migrationバックアップ後にin-placeでforward migrationを適用する。DBがアプリより新しい場合はfail-fast（[ADR-0023](adr/0023-in-place-migration-simplification.md)、[ADR-0008](adr/0008-persistence-topology-query-ownership-playback-ids.md)）
- データルートはADR-0007に従い、Linuxでは `${XDG_DATA_HOME:-$HOME/.local/share}/mimimilli`、Windowsでは `%LOCALAPPDATA%\mimimilli`。`MIMIMILLI_DATA_DIR` で上書きできる

## 主要データフロー

- 開発時（fixture）: server（Bun、`MIMIMILLI_ADAPTER=fixture`）と client（Vite）を別々の portless サービスとして起動する。client は Vite proxy で同じ worktree の `api.mimi` へ接続する
- 開発時（real）: server と client を別々の portless サービスとして起動する。client は Vite proxy で同じ worktree の `api.mimi` へ接続する
- スキャン: `POST /api/scan` がジョブを開始し、進捗は SSE が現在状態で配信する（[ADR-0030](adr/0030-job-progress-sse-current-state.md)）。APIの契約は [HANDOFF.md](HANDOFF.md)。直近のスキャンの記録（完了時刻・更新済み）はサーバーのメモリに持ち、次のスキャンかサーバー再起動まで残る。新規作品・更新済みの作品本体は `POST /api/library/works` の `scanRecord` から取る。要対応は保存済みのデータ（catalogの診断投影と作品の状態）から返し、未登録候補は `ScanSession` の候補プールから返す。ジョブの完了結果は結果を持たず完了時刻だけを運ぶ
- DLsite: 取得は `POST /api/dlsite/jobs`（`DlsiteJobManager`）が始める。スキャン・登録・root再設定は取得しない。ジョブは作品ページとカバーを `DlsiteCache` へ記録し、同じRJコードを持つ作品の `work_dlsite.state_json` を再投影する（作品の正本とタイトル・タグ・カバーは変えない）。進捗は `GET /api/dlsite/jobs/events` のSSE（接続時に現在のジョブを `snapshot` で送る。[ADR-0030](adr/0030-job-progress-sse-current-state.md)）。候補の追加（`POST /api/scan/candidates/register`）、Filesの作品登録、作品ページの適用（`POST /api/dlsite/:id/apply`）はクライアントからDLsite情報を受け取らず、サーバーがキャッシュを読み、`shared/src/dlsite.ts` の `planDlsiteRegistration`・`planDlsiteApply` で書く内容を決める。この3つはDLsiteへHTTPを出さない（[ADR-0033](adr/0033-dlsite-fetch-before-register.md)、[dlsite.md](dlsite.md)）
- root再設定: root変更と初回設定は `POST /api/root-reconfiguration` だけで行う。実行中のscan・DLsite取得ジョブを取り消してから `root_folder` と再設定中状態を user DB へ同時に確定し、202 を返したあと、新rootの配下にない作品のcatalog行を削除してフルスキャンでcatalogと候補を作り直す。再設定中と失敗中は `app.ts` のmiddlewareが許可リスト以外の `/api` を409 `root_reconfiguring` で拒否する。状態は `GET /api/root-reconfiguration` と `GET /api/settings` の `rootReconfiguration` で取得する（[ADR-0029](adr/0029-root-reconfiguration-workflow.md)）
- ファイルDB経路のフルスキャンは `scanWorker.ts` の Worker スレッドで実行し、メインスレッドのイベントループを塞がない。完了時の `ScanExecution`（`ScanResult` + 候補プール + rootの同一性）は、サーバー層の `ScanSession` が候補プールとスキャンの記録をまとめて差し替える。直したRJコードは `ScanSession` がプロセス寿命で持ち、候補から登録したときと、プールから外れたときに消える。候補の規則（可視性の適用・RJコードの上書き・登録の集約）は `ScanSession` にあり、adapter は除外と登録済みの判定・DLsite状態・1件の登録という素材だけを返す。候補として返すときは、catalogを正として登録済み（自分自身か祖先フォルダー）を除く
- メディア配信: client がメディア URL を組み立て（`entities/work/api.ts`）、`/api/media/*` ルートが `DataAdapter.locateMedia()` 経由でアダプタ（実ファイル or fixture の合成メディア）から実体を取得して配信する

## ファイルシステムと配信の安全性

`/api/fs`（物理FSブラウズ）と `/api/media/*`（メディア配信）が扱う物理パスは、すべて `server/src/adapters/real/paths.ts` の `resolveWithin` に集約してパス解決する。`realpath` で実パスに解決したうえでルートフォルダー配下にあることを検証し、配下でない・存在しない場合は `null` を返す（パストラバーサル対策）。音声配信は HTTP Range（206）に対応する。サーバーは音声のデコード・変換をしない。

## 公開範囲と配布

- サーバーの bind は `127.0.0.1` に固定している。LAN 内の別端末への公開は認証とセットで将来対応する
- 全リクエストで `Host` を検証し、loopback（`localhost`・`127.0.0.1`・`[::1]`・`*.localhost`、ポートは不問）以外は 403 にする（DNSリバインディング対策）。`Host` が無い要求も 403 にする。GET/HEAD/OPTIONS 以外は `Origin` がloopbackでない場合と `Sec-Fetch-Site: cross-site` も 403 にする（CSRF対策）。どちらのヘッダーも無い要求は通す
- JSON本文を読む route は、本文があって `Content-Type` が `application/json` でなければ 415 にする。CORS ヘッダーは出さない
- カバー・音声・ワークスペースのファイルは、作品フォルダーまたはルート内に `realpath` で封じ込め、通常ファイルだけを扱う。DLsiteカバーは作品フォルダー内の一時ファイル経由で、revision照合の後に作品の配置から導いた名前へ確定する（symlinkを追従しない。[ADR-0035](adr/0035-dlsite-cover-name-from-placement.md)）
- リクエスト本文の上限は64MiB。超過はBunが本文なしの413を返すため、ApiError形式にならない。workspace pathの長さ上限は4096
- 開発serverと配布ランタイムはBunを使う。Windows配布物はsharpの外部資産を含むzipを前提とし、compile・実機smokeは配布タスクで整備する
- システムトレイ常駐・インストーラー・コード署名も将来検討事項で、詳細設計は未着手

## 関連文書

- [ADR-0001: API サーバーを TypeScript（Hono）で新規開発する](adr/0001-typescript-api-server.md)
- [ADR-0002: モックを本実装サーバーの fixture アダプタとして統合する](adr/0002-mock-as-fixture-adapter.md)
- [ADR-0007: Windows配布ランタイムにBunを使う](adr/0007-bun-distribution-runtime.md)
- [ADR-0008: 永続化トポロジー・検索所有権・再生IDを分離する](adr/0008-persistence-topology-query-ownership-playback-ids.md)
- [ADR-0025: 正本の変更・投影・閲覧を責務として分離する](adr/0025-source-mutation-projection-read-separation.md)
- [ADR-0028: 作品を変更する操作とキャッシュ更新方針を entities/work/model に集約する](adr/0028-work-management-mutation-ownership.md)
- [ADR-0029: root変更を再設定ワークフローとして扱う](adr/0029-root-reconfiguration-workflow.md)
- [ADR-0031: ナビゲーション状態を型付きAppRouteに一本化する](adr/0031-app-route-navigation.md)
- [ADR-0040: ライブラリのビューをスマートフォルダーに一本化し、条件の木で評価する](adr/0040-smart-folder-condition-tree.md)
- [ADR-0041: ライブラリを本体にしてサイドバーを1本にし、再生中を重なる層にする](adr/0041-library-sidebar-shell-navigation.md)
- [ADR-0042: ドラッグ＆ドロップの基盤に Pragmatic drag and drop を使う](adr/0042-pragmatic-drag-and-drop.md)
- [requirements-v4.md](requirements-v4.md) — 機能・UX 要件
- [HANDOFF.md](HANDOFF.md) — 開発の現状・引き継ぎ
- [design-system.md](design-system.md) — フロントエンドのデザイン規約
