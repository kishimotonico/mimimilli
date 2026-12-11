---
id: TASK-586.2
title: プレイリストの保存の表と API を足す
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 11:02'
labels:
  - server
  - library
dependencies: []
parent_task_id: TASK-586
ordinal: 768000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階1。shared の ItemRef（作品まるごと／トラック1つ）、user DB の playlists・playlist_items、一覧・作成・名前変更・削除・項目の追加・移動（これらをこの項目の前へ）・取り外しの API と schema。登録解除で項目を消す。フィクスチャアダプタにも同じ実装。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 user DB の migration で playlists と playlist_items ができる
- [x] #2 API と zod の schema があり、契約テストが通る
- [x] #3 項目の移動は「これらをこの項目の前へ」で、別のタブで足した項目が移動で消えないことをテストで確かめる
- [x] #4 作品の登録解除で、その作品の項目が同じトランザクションで消える
- [x] #5 フィクスチャアダプタが同じ振る舞いをする
- [x] #6 pnpm check && pnpm test が通る
- [x] #7 playlists がピン留め・非表示・最近足した日時を持ち、それぞれを変える API がある。項目を足すと最近足した日時が進む
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
user DB migration 0012 で playlists（pinned・hidden・last_added_at、check (not (pinned and hidden))）と playlist_items を足した。API は server/src/routes/playlists.ts、schema は shared/src/playlist.ts・itemRef.ts。並び・フラグ・項目の位置の規則は server/src/core/playlistOrder.ts に置き、real（playlistRepository.ts）と fixture（adapters/fixture/playlist.ts）が同じ規則で書く。登録解除は UserWorkStateRepository.deleteWorkUserState が work_states と項目を1トランザクションで消し、fixture は removeWorks で消す。契約テスト server/tests/playlists.test.ts（9ケース×real/fixture）。client の QueueItem の work・track を ItemRef の型に乗せた（ドラッグのデータは TASK-586.7）。pnpm check && pnpm test: server 1638 pass、client 2381 pass。

レビュー対応: 取り消しを POST /playlists/restore・POST /playlists/:id/items/restore に分け、catalog を確かめず日時・項目 ID ごと戻す（lastAddedAt は進めない、件数の上限なし）。削除の応答に createdAt と項目の ID・日時を足した。移動は無い項目 ID を飛ばす。catalog の確かめを書き込みと同じ同期区間へ移し、fixture の判定を real にそろえた。missing の扱いと unregister-missing の契約テストを足した。pnpm check && pnpm test: server 1642 pass、client 2381 pass。

再レビュー対応: items/restore は戻す先が無ければ末尾へ戻す（409 は項目 ID の重複だけ）。pnpm check && pnpm test: server 1644 pass、client 2381 pass。
<!-- SECTION:NOTES:END -->
