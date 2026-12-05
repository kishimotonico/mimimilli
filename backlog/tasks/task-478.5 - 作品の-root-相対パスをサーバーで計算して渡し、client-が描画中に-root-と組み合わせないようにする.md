---
id: TASK-478.5
title: 作品の root 相対パスをサーバーで計算して渡し、client が描画中に root と組み合わせないようにする
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 19:40'
updated_date: '2026-12-05 22:47'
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
- [x] #1 Work（詳細）と WorkEditSnapshot がサーバーで計算した root 相対パスを持ち、real・fixture の両方が返す
- [x] #2 client が作品の物理パスと rootFolder を組み合わせず、relativeToRoot を呼ばない
- [x] #3 root 配下の判定が、不変条件を作る側（root 再設定の削除）と前提にする側で同じ文字列判定になっている
<!-- AC:END -->







## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
relativePath は root 外の作品（旧 root の行方不明など）で null。WorkRecord は保存用（relativePath なし）。smoke 118 pass、失敗2件は ERR_NETWORK_CHANGED と起動待ちで、単体の再実行で通過。
<!-- SECTION:NOTES:END -->
