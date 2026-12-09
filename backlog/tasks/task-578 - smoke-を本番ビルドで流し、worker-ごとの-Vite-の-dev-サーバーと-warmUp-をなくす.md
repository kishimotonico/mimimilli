---
id: TASK-578
title: smoke を本番ビルドで流し、worker ごとの Vite の dev サーバーと warmUp をなくす
status: To Do
assignee: []
created_date: '2026-12-09 07:21'
labels:
  - client
  - test
dependencies:
  - TASK-577
  - TASK-576
priority: high
ordinal: 745000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
今の smoke（client/tests/smoke/fixtures.ts）では、4つの worker がそれぞれ fixture の Bun サーバーと Vite の dev サーバーを立て、初回表示の warmUp（上限90秒）を待つ。TASK-572 では、smoke の全件実行24回の失敗136件のうち約87%が環境由来で、その多くが warmUp の超過、.mll-sidebar が20秒出ない、ERR_NETWORK_CHANGED だった。各テストが新しい context で約540モジュールを取り直していることも、遅さの原因と見ている（推測）。案: test:smoke の globalSetup で、ロックを取ったあとに vite build を毎回1回走らせる（古い dist で通るのを防ぐ）。各 worker は Bun（fixture アダプタ＋MIMIMILLI_STATIC_DIR の静的配信、ADR-0024）だけを立て、Vite の spawn・空きポートの確保・warmUp を消す。popoverMenu.smoke.spec.ts が使う tests/smoke/harness/popover-menu.html は、smoke 用のビルドの入口に足す。本番ビルドでは StrictMode と DEV 限定の検査（DialogLayer.tsx など）が smoke に効かなくなる。持ち主は dev サーバーで確かめるので許容する方向。先にスパイクで測ってから切り替える。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 今の形と本番ビルドの形で、同じ条件（負荷あり・なし）の全件 smoke を数回ずつ流し、1回の時間（ビルド込み）と失敗の数を比べた結果が実装メモにある。失敗は、ネットワーク変化の注記が付いたものと、それ以外に分けて数えている
- [ ] #2 比べた結果で切り替えると決めた場合、smoke の worker が Vite を起動せず、fixtures.ts から Vite の起動・空きポートの確保・warmUp の処理と上限の定数が消えている
- [ ] #3 popoverMenu の harness のページが、本番ビルドの smoke で開ける
- [ ] #4 smoke で StrictMode と DEV 限定の検査が効かなくなることと、その扱いが ADR に残っている
- [ ] #5 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->
