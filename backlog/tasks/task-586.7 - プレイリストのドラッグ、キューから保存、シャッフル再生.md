---
id: TASK-586.7
title: プレイリストのドラッグ、キューから保存、シャッフル再生
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 15:36'
labels:
  - client
  - library
  - player
dependencies: []
parent_task_id: TASK-586
ordinal: 773000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階6。ドラッグのデータを ItemRef[] に変える変換を1つにし、enqueueRefs にまとめる。作品・トラック行をサイドバーのプレイリストへ落とせる。プレイリストの行をキューへ落とせる。キューから保存（畳み方の純関数）。シャッフル再生は項目の単位で混ぜ、作品まるごとは中の順を保つ。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 ドラッグのデータから ItemRef[] への変換が1か所にあり、キューへの追加は enqueueRefs を通る
- [x] #2 作品・トラック行をサイドバーのプレイリストへ落とせる
- [x] #3 プレイリストの行をキューへ落とせる
- [x] #4 キューを新しいプレイリストとして保存でき、畳み方の純関数に単体テストがある
- [x] #5 シャッフル再生が項目の単位で混ぜ、作品まるごとは中の順を保つ（単体テスト）
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
enqueueRefs に集約（enqueueWorks/enqueueTrack は廃止）。変換は entities/playlist/model/dragRefs.ts、灰色除外は useDragRefs。サイドバーの行へのドロップは usePlaylistRowDrop、節の自動開きは SidebarSection の opensOnDrag。キューから保存は entities/player/model/queueToPlaylist.ts、シャッフルは shuffled。smoke: playlistDrag 7件。

レビュー対応: 展開に isDefaultVariant を足し既定でない構成はトラックの項目に分ける（キュー保存の形は LIST_VERSION 4）。灰色の除外はドラッグを始める側の addRefs に移し useDragRefs を廃止。
<!-- SECTION:NOTES:END -->
