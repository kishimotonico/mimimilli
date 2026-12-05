---
id: TASK-478.5
title: 作品の root 相対パスをサーバーで計算して渡し、client が描画中に root と組み合わせないようにする
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-05 19:40'
updated_date: '2026-12-05 19:41'
labels:
  - ui
  - server
dependencies: []
parent_task_id: TASK-478
priority: high
ordinal: 707000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-478.2 で relativeToRoot を境界つきにし、root 外の絶対パスは例外にした。client は描画中に作品の物理パスと設定の rootFolder を組み合わせて relativeToRoot を呼んでいる（WorkPage.tsx:93-96 の projectionWorkspacePath、useInlineTitleEdit.ts:94）。別タブで root を再設定した（drift）とき、settings クエリが先に新しい root になり、旧 root 配下の作品と同じコミットで描画されて例外になる（rootReconfigurationController.ts、ReconfigurationReadyEffect.tsx）。WorkListItem はすでにサーバーが relativePath を計算して渡しているので、詳細（Work）と WorkEditSnapshot も同じ形にそろえる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Work（詳細）と WorkEditSnapshot がサーバーで計算した root 相対パスを持ち、real・fixture の両方が返す
- [ ] #2 client の WorkPage・WorkPane・useInlineTitleEdit・useWorkPlayback が作品の root 相対パスを使い、rootFolder と物理パスを組み合わせない
- [ ] #3 client で relativeToRoot を呼ぶのは、相対パスをそのまま通す openPathInFiles だけになっている
- [ ] #4 root を別タブで再設定したときの描画で例外にならないことを、テストで確かめている
<!-- AC:END -->
