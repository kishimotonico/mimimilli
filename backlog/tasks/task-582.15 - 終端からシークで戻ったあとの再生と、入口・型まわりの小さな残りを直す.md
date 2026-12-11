---
id: TASK-582.15
title: 終端からシークで戻ったあとの再生と、入口・型まわりの小さな残りを直す
status: Done
assignee: []
created_date: '2026-12-11 04:37'
updated_date: '2026-12-11 04:55'
labels:
  - player
dependencies: []
parent_task_id: TASK-582
priority: medium
ordinal: 763000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計の再レビュー（/tmp/claude-1000/s/573137399354/scratchpad/design-review-2/review.md）の N10・N14。終端で止まったあとシークで戻ると相は ended(atEnd:false) のままで、再生を押すと後から足した次の項目へ移る。ほかに、ファイルの再生が usePlayWork を通らない、PlaybackControls/PlaybackLifecycle の絞りが型だけ、nextInsertAnchor を忘れる決まりが2か所、reducePreparation の置き場所。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 終端で止まったあとシークで戻って再生を押すと、戻した位置から同じトラックが鳴る（単体テスト）。終端のまま再生を押したときの挙動は今のまま
- [x] #2 Files の再生が画面の入口（usePlayWork 相当）を通り、失敗がトーストで知らされる
- [x] #3 usePlaybackLifecycle を使えるのが app 層だけであることを lint か層の規則で縛る
- [x] #4 nextInsertAnchor を忘れる決まりが1か所にまとまる
- [x] #5 reducePreparation が名前と中身の合うモジュールにある
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
