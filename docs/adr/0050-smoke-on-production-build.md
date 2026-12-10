# ADR-0050: smoke を本番ビルドで流す

- ステータス: 承認
- 日付: 2026-12-11
- 関連: [ADR-0018](0018-vite-client-bun-server-separation.md)、[ADR-0020](0020-smoke-webserver-log-wait-readiness.md)、[ADR-0024](0024-bun-static-dist-serving.md)、TASK-578

## 文脈

smoke は worker（4本）ごとに fixture の Bun サーバーと Vite の dev サーバーを立て、初回表示の warmUp（上限90秒）を待ってからテストに入っていた。失敗の大半は warmUp の超過、`.mll-sidebar` が出ない、`ERR_NETWORK_CHANGED` といった環境由来で、各テストが新しい context で約540モジュールを取り直すことも遅さの原因だった。

同じ条件で全件（138件）を3回ずつ流して比べた。負荷なしは、ほかに重い処理が無い状態（各回の前に load average の1分値が3未満）。負荷ありは、`pnpm --filter @mimimilli/client exec vitest run` を繰り返し並行で流した状態。

| 形                           | 条件     | 1回の時間（ビルド込み） | 通過・失敗                |
| ---------------------------- | -------- | ----------------------- | ------------------------- |
| Vite dev の形                | 負荷なし | 191・190・187秒         | 138通過・失敗0（3回とも） |
| Vite dev の形                | 負荷あり | 297・301・305秒         | 138通過・失敗0（3回とも） |
| 本番ビルド（Bun の静的配信） | 負荷なし | 104・101・101秒         | 138通過・失敗0（3回とも） |
| 本番ビルド（Bun の静的配信） | 負荷あり | 160・162・160秒         | 138通過・失敗0（3回とも） |

失敗はどの形でも出ず、ネットワーク変化の注記つきの失敗も無かった。今回の標本では安定性の差は測れていない。時間は負荷なし・負荷ありのどちらも約46%短くなった（ビルドは約9秒で、時間に含む）。

## 決定

- `pnpm test:smoke` の globalSetup が、smoke のロックを取ったあとに `client/vite.smoke.config.ts` で `client/dist-smoke` を毎回ビルドする。古い成果物では通らない
- ビルドは `vite build` の子プロセスで、`NODE_ENV=production` を明示して流す。Playwright の中で Vite の JS API を呼ぶと Playwright 本体の `process.env.NODE_ENV` が書き換わり、シェルの `NODE_ENV` によっては本番ではないバンドルになるため
- `--ui` と watch はロックを取らないので、通常の smoke の出力先を壊さないよう、別の出力先（`client/dist-smoke-session`）に `vite build --watch` を常駐させる。最初のビルドが終わってから始まり、`client/src` の変更は自動でビルドし直されて、再実行で反映される。終了時に止める
- `vite.smoke.config.ts` は本番の設定に、`tests/smoke/harness/popover-menu.html` を入口として足し、ソースマップを出す。ページの URL は `/tests/smoke/harness/popover-menu.html` のまま。入口が増えるので、チャンクの構成は本番（`client/dist`）と同じにならない（React などが共有チャンクに出る）。それでも受け入れる
- worker は fixture アダプタの Bun サーバーだけを立て、`MIMIMILLI_STATIC_DIR=client/dist-smoke` で SPA と API を同じ起点から配る（ADR-0024）。Vite の起動・空きポートの確保・warmUp は持たない。Vite の API プロキシも通らない
- 手作業で見る開発（`pnpm dev`、`dev:fixture:*`）は変えない。持ち主は Vite の dev サーバーで確かめる

## 帰結

本番ビルドでは、dev でだけ効いていた次の検査が smoke で効かなくなる。

| 検査                                                                                                                                                              | smoke での扱い                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/src/main.tsx` の `React.StrictMode`（effect の二重実行・再マウントでの取り違えの検出）                                                                    | 効かない。`usePlayer`・`FocusMode`・`PlayerRuntimeProvider` の単体テストが StrictMode 下の挙動を押さえている。ほかの画面は持ち主が dev サーバーで確かめる       |
| `client/src/shared/ui/dialog/DialogLayer.tsx` の `import.meta.env.DEV` 検査（AnimatePresence の外への配置）                                                       | 効かない。この検査は dev でだけ投げるので、smoke が通っていた時点で AnimatePresence の外の配置は無かった。単体テスト（vitest）は DEV で動くので、そちらでは効く |
| React とライブラリ（Ark UI・TanStack Query・motion など）の dev 警告（key の重複・DOM の入れ子の誤りなど）の `console.error`。`assertNoErrors` が空を要求していた | 効かない。本番ビルドは警告を出さない。ただし例外・pageerror・失敗したリクエスト・本番でも出る `console.error` は今までどおり拾う                                |
| `client/src/app/Providers.tsx` の Query devtools（DEV 限定）                                                                                                      | 失う物は無い。本番ビルドには入らない                                                                                                                            |

本番ビルドで smoke を流すことで、次の経路は smoke で初めて通る。遅延チャンクの読み込み、本番の CSS の結合順、`/assets/` のキャッシュ、事前圧縮（br・gzip）の配信。

- 失う物を補うために StrictMode の smoke は足さない。補いが要る不具合が出たら、そのとき単体テストか dev サーバーの確認で押さえる
- `client/dist-smoke` と `client/dist-smoke-session` は `.gitignore` に入れる。`client/dist`（`pnpm build`・preview）とは別の場所なので、互いを消さない
- 静的配信は存在しないパスにも `index.html` を 200 で返すので、harness がビルドから落ちると、404 ではなくロケータ待ちの時間切れで落ちる
- smoke の実行は毎回ビルド（約9秒）を含む
