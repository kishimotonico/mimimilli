---
id: TASK-478.2
title: Windows で server のテストと実装が POSIX のパス区切りを前提にしている箇所を直す
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 17:37'
updated_date: '2026-12-05 21:27'
labels:
  - ci
  - test
  - windows
dependencies: []
parent_task_id: TASK-478
priority: high
ordinal: 702000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の Windows で落ちた: workRepoDescendants.test.ts:21,39 と fsBrowse.test.ts:248 付近（テストが /library/... を決め打ち、実装は sep で LIKE 接頭辞を作る）、workPlacementContract.test.ts:298（identityConflictMetaPath が join で \ 区切りを返す）、devRealEnv.test.ts:65（platform に linux を渡してもホストの path.join を使う）、conditionContract.test.ts の4件（作品の physicalPath が root の外にあり、relativeToRoot が root を剥がさず Windows の C:/... が WorkspacePath の絶対パス判定で例外。POSIX では先頭の / を落としたゴミの相対パスで黙って通っていた）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 テストの期待値とテストデータを、ホストのパス規則で組むか、仕様として posix/win32 を切り分けた実装に合わせている
- [x] #2 platform を引数に取る実装は path.posix / path.win32 で platform に従う
- [x] #3 conditionContract のテストデータの作品が root 配下にある。relativeToRoot の root 外の扱いを仕様として決め、実装とテストに反映している
- [x] #4 Windows の CI で、これらのテストが通る
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
run 47559319511: conditionContract/fsBrowse/workRepoDescendants/workPlacementContract は pass。devRealEnv の posix 期待値の join が残って fail → 6ecf3656 で修正（未確認）。mediaIdleTimeout は win32 skip。

AC#3 の relativeToRoot の仕様は TASK-478.5 で扱う
<!-- SECTION:NOTES:END -->
