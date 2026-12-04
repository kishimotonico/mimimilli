---
id: TASK-546
title: A-B リピートの smoke が、再生の進みを待たずに B を置いて揺れるのを直す
status: To Do
assignee: []
created_date: '2026-12-04 10:42'
labels: []
dependencies: []
priority: medium
ordinal: 684000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
playerDock.smoke.spec.ts の A-B リピートのテストは、A を設定したあと固定で1.2秒待って B を設定する。負荷で再生が進まないと A と B が同じ位置になり、AbRepeatMarks は b > a のときしか区間を描かないので、印は2つ出るのに区間が0件で落ちる（TASK-545 の最終確認で1回発生）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A を設定したあと、固定時間ではなく再生位置が A より進んだことを待ってから B を設定する
- [ ] #2 playerDock.smoke.spec.ts を続けて数回流して、A-B のテストが毎回通る
<!-- AC:END -->
