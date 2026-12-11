# mimimilli

ローカル音声作品を管理して再生する Web アプリ。
DLsite や FANZA からダウンロードした音声作品を、手元の環境で快適に扱うためのツールです。

## 特徴

- **Library モード**：軸レール（サークル、CV、タグなどの値ブラウズ）と結果面で登録済み作品をブラウズし、作品を選ぶと右にプレビューを開く
- **Files モード**：ルートフォルダー以下の物理ファイルシステムをそのまま巡回し、未登録フォルダーも表示
- **タグ AND/OR 絞り込み**：複数タグを組み合わせ、ヒット件数をリアルタイム更新
- **スマートフォルダー**：WHERE/AND/AND NOT の保存クエリで作品を動的に抽出
- **タグベースの管理**：フラットタグと Annotated タグ（`cv/名前`、`サークル/名前`）で作品を整理
- **メタファイル駆動**：`mimimilli.json` を正本とし、SQLite は検索と一覧表示のキャッシュとして再構築可能
- **スキャンと登録**：ルートフォルダーを走査して未登録の候補を検出し、選んだものを登録するとメタファイルを生成
- **常駐プレイヤー**：作品を眺めながら再生を継続し、左ナビの「再生中」タブで大きく表示

## スクリーンショット

![Library モード](docs/assets/readme/library-mode.png)
Library モード（軸レール・作品一覧・詳細プレビューと再生バー）

![Files モード](docs/assets/readme/files-mode.png)
Files モード（物理フォルダーの巡回とポップアッププレイヤー）

## 技術スタック

| レイヤー             | 技術                                                    |
| -------------------- | ------------------------------------------------------- |
| バックエンド         | Hono + Bun（TypeScript、`bun --watch` で実行）          |
| フロントエンド       | React 19 + TypeScript                                   |
| ビルド               | Vite 7                                                  |
| 状態管理             | TanStack Query + Jotai                                  |
| スタイリング         | Tailwind CSS 4                                          |
| データベース         | SQLite（Drizzle ORM / `bun:sqlite`、catalog/userの2DB） |
| API 契約             | Zod スキーマ（`shared/` で client と server が共有）    |
| 開発プロキシ         | portless                                                |
| パッケージマネージャ | pnpm（ワークスペース：client / server / shared）        |

## セットアップ

### 前提条件

- **Node.js** 24+
- **pnpm**（開発は v11 系で確認）
- **Bun**（server の実行・テストに使用。`pnpm install` で入るので別に入れなくてよい）

### インストールと起動

```bash
# リポジトリのクローン
git clone <repository-url> mimimilli
cd mimimilli

# 依存関係（ルートのワークスペースで一括）
pnpm install

# 開発サーバー起動（Vite + Bun fixture サーバーを並列起動）
pnpm dev
# => http://mimi.localhost:1355
```

`pnpm dev` は `pnpm dev:fixture:large`（実ライブラリ規模を模した1000件のシナリオ）のエイリアスとして、ルートから Vite と Bun fixture サーバーを並列起動する。
Vite は `/api` を同じ worktree の Bun サーバー（portless サービス `api.mimi`）へ proxy する。
代表的な fixture シナリオは、次のコマンドで切り替える。

```bash
pnpm dev:fixture           # 手書きシードの11件のみ
pnpm dev:fixture:new-work
pnpm dev:fixture:identity-conflict   # 単一ファイル形式のID重複
pnpm dev:fixture:empty
pnpm dev:fixture:errors
pnpm dev:fixture:scan-review
```

実 SQLite と実ファイルシステムの real アダプタへ接続する場合は、サーバーとフロントを一括起動できる。

```bash
# API サーバー（real アダプタ）とフロントを起動
pnpm dev:real
# => http://api.mimi.localhost:1355
# => http://mimi.localhost:1355
# データルートは MIMIMILLI_DATA_DIR で上書き可
```

サーバーとフロントを別々に起動する場合は、次のコマンドを使う。

```bash
# ターミナル 1: API サーバーを起動（real アダプタ）
pnpm dev:real:server
# => http://api.mimi.localhost:1355

# ターミナル 2: フロントを API サーバーへ向けて起動
pnpm dev:real:client
# => http://mimi.localhost:1355
```

`pnpm dev:real` はサーバーと client を並行起動するため、サーバーの起動完了前に client が一時的に API 接続に失敗することがある。
その場合はブラウザをリロードすればよい。
real サーバーと client は portless から動的ポートを割り当てられる。
起動ラッパー（`scripts/dev-client.mjs`）が `portless get api.mimi` で同じ worktree の API URLを解決するため、複数の worktree でも接続先が混ざらない。

real アダプタを使う場合、初回起動後に UI からルートフォルダーを設定する。
DBはデータルートの `db/catalog.sqlite` と `db/user.sqlite` に作る。既定のデータルートはLinuxが `${XDG_DATA_HOME:-$HOME/.local/share}/mimimilli`、Windowsが `%LOCALAPPDATA%\mimimilli`。`MIMIMILLI_DATA_DIR` には相対パスも指定でき、起動時に絶対パスへ解決する。

### 検証

ローカルでは次を実行する。

```bash
pnpm check          # shared + server + client の型チェック
pnpm test           # server + client のユニットテスト
pnpm smoke:real     # 固定のサンプル音声で real 経路を手動スモーク
pnpm test:server    # server のみ（Bunランナー、テストAPIはnode:test互換）
pnpm test:client    # client のみ（vitest）
pnpm test:smoke     # Playwright スモークテスト（roleベースの動作確認）
```

### CI（GitHub Actions）

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) が `master` への push と pull_request で次の3ジョブを実行する。

- `check-and-test`: Ubuntu 上で `pnpm check && pnpm test:run` を実行し、client をビルドする
- `check-and-test-windows`: windows-latest 上で `pnpm check && pnpm test:run` を実行する
- `smoke`: Ubuntu 上で `pnpm test:smoke:run` を実行する。失敗時は Playwright の report と trace を artifact として保存する

同じブランチで新しい実行が始まると、古い実行は取り消される（concurrency）。ブランチ保護を使う場合は、GitHub のリポジトリ設定でこれらのジョブを required check に指定する。

## 使い方

1. 初回起動時にルートフォルダー（音声作品を保存しているフォルダー）を選択
2. スキャンが実行され、未登録の作品候補が検出される。登録したい候補を選んで登録する
3. Library モードで軸ピボットを表示し、Files モードで物理フォルダーを巡回
4. タグの追加や削除で作品を整理

### メタファイルについて

各作品フォルダー内に `mimimilli.json` を配置すると、mimimilli はそのフォルダーを作品として認識します。
メタファイルがないフォルダーは、スキャンで作品の候補として検出され、登録操作の際に `mimimilli.json` が生成されます。

```jsonc
{
  "id": "<uuid>",
  "title": "作品タイトル",
  "urls": [{ "label": "DLsite", "url": "https://..." }],
  "tags": ["バイノーラル", "cv/名前", "サークル/名前"],
  "coverImage": "cover.jpg",
  "variants": [
    {
      "id": "<uuid>",
      "name": "default",
      "tracks": [
        { "id": "<uuid>", "title": "導入", "file": "01_導入.mp3" },
        { "id": "<uuid>", "title": "本編", "file": "02_本編.mp3" },
      ],
    },
  ],
  "defaultVariantId": "<uuid>",
  "createdAt": "2026-01-01T00:00:00.000Z",
}
```

各 `id`（作品・バージョン・トラック）は UUID v4 で、登録時に自動生成される。手書きする必要はない。スキーマの正典は `shared/src/meta.ts`（`metaFileSchema`）。

### キーボードショートカット

| キー      | 機能                     |
| --------- | ------------------------ |
| `Space`   | 再生/一時停止            |
| `←` / `→` | 10秒戻す / 10秒送る      |
| `Q`       | 再生キューを開閉         |
| `Escape`  | パネルやモーダルを閉じる |

`Space` と `←` / `→` は、入力欄にフォーカスがある間は無効。

## プロジェクト構造

```
mimimilli/
├── client/                  # フロントエンド (React 19 + TypeScript + Vite)
│   ├── src/
│   │   ├── app/             # アプリルート、プロバイダー、グローバルショートカット
│   │   ├── features/        # 機能単位モジュール (画面・操作ごと)
│   │   ├── entities/        # ドメインエンティティ (API・クエリキー・状態)
│   │   └── shared/          # 共通ユーティリティ、UI、API クライアント
│   ├── tests/
│   │   ├── helpers/         # テスト共通ヘルパー
│   │   ├── smoke/           # Playwright smoke テスト
│   │   └── unit/            # vitest 単体テスト
│   ├── vite.config.ts
│   ├── vitest.config.ts
│   └── package.json
├── server/                  # HTTP API サーバー (Hono + Bun / TypeScript)
│   └── src/
│       ├── index.ts         # エントリポイント (env: PORT/MIMIMILLI_ADAPTER/MIMIMILLI_DATA_DIR/MIMIMILLI_MOCK_SCENARIO)
│       ├── app.ts           # createApp（アダプタ注入）
│       ├── adapter/         # DataAdapter インターフェース
│       ├── adapters/
│       │   ├── fixture/     # インメモリ開発データ（旧 client/mocks を統合）
│       │   └── real/        # SQLite(Drizzle) + 実FS: スキャン・DLsite・メタ・リポジトリ
│       ├── core/            # 純粋関数によるドメインロジック
│       └── routes/          # HTTP ルート定義
├── shared/                  # Zod スキーマ正典（API 契約、client/server 共有）
├── scripts/                 # 開発用スクリプト（レイヤー境界検査など）
├── backlog/                 # タスク管理（Backlog.md CLI。`pnpm backlog` で操作、直接編集禁止）
└── docs/                    # 設計ドキュメント（地図は docs/README.md）
    ├── HANDOFF.md           # 開発の現状・引き継ぎ
    ├── adr/                 # アーキテクチャ決定記録
    └── design-system.md      # デザインシステム規約（カラートークン等）
```

## 開発ドキュメント

開発に参加する場合は、次の順に読むと現状を把握できます。

- [docs/README.md](docs/README.md) — ドキュメント全体の地図（どれが現行の正か）
- [docs/HANDOFF.md](docs/HANDOFF.md) — アーキテクチャ・開発コマンド・ハマりどころの引き継ぎ
- 未完了タスク — `pnpm backlog task list --plain`（[Backlog.md CLI](https://github.com/MrLesk/Backlog.md) で管理）
- [AGENTS.md](AGENTS.md) — コミット規約・実装方針などの開発ルール

## ライセンス

Private
