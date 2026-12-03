---
id: TASK-523
title: テストが一時ディレクトリを /tmp に残さないようにする
status: Done
assignee: []
created_date: '2026-11-24 05:10'
updated_date: '2026-12-03 13:08'
labels:
  - test
dependencies: []
priority: low
ordinal: 642000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
server のテストが mkdtempSync で作った一時ディレクトリを後始末していない。2026-11-24 時点の /tmp に mimimilli-static-* 5195個、mimimilli-origin-* 744個、mimimilli-static-no-index-* 743個、mimimilli-settings-route-* 740個、mimimilli-static-outside-* 371個、mimimilli-sample-library-* 364個、works-query-contract-* 268個、condition-contract-* 158個が残っていた（例: server/tests/requestOrigin.test.ts の「静的配信にもHost検証が効く」は finally で app.shutdown() だけして dir を消していない）。TASK-520 の調査中に発見。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 pnpm test を1回流す前後で /tmp 直下の mimimilli-*・works-query-contract-*・condition-contract-* の数が増えない
- [x] #2 一時ディレクトリの作成と後始末が共通の仕組みに寄っていて、テストごとに rmSync を書き忘れる形になっていない
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
計測: pnpm test 1回の前後で /tmp 直下の mimimilli-*・works-query-contract-*・condition-contract-* は 2398 → 2398（ロック内で計数、増加なし）。リポジトリルートから bun test server/tests/... を流しても残らない（testDirectory.test.ts が server とルートの両 cwd で子プロセスの bun test を流して確認）。

Windows 実機で testDirectory.test.ts の子プロセスのパス引数（./tests\helpers\leakProbe.ts）を確認する。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
一時ディレクトリは helpers/testDirectory.ts の makeTestDirectory が作り、作ったスコープの afterAll で消す。preload に頼らないので、リポジトリのルートから実行しても残らない。後始末の失敗は残りを片づけてから queueMicrotask で投げ、終了コードに出す。スコープより長く使う3箇所は manual で自分で消す。pnpm test の前後、ルートからの実行、名前で絞って0件にした実行のいずれでも /tmp の数は増えない。Windows 実機での子プロセスのパス引数は、実装メモのとおり次の実機確認で見る。master へ 4566d6f0 でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
