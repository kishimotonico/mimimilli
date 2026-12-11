---
id: TASK-582.4
title: プレイヤーを再生サービスに入れ替え、すべての入口をキュー経由にする
status: Done
assignee: []
created_date: '2026-12-10 17:50'
updated_date: '2026-12-10 19:44'
labels:
  - player
dependencies:
  - TASK-582.2
  - TASK-582.3
parent_task_id: TASK-582
priority: high
ordinal: 751000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-582.3 の芯を使う React の外の再生サービスを app 層で組み立て、PlayerController・usePlayerRuntime の配線（入れ子の dispatch、capabilities の登録）を置き換える。記録係・MediaSession を出来事の聞き手にし、次の作品の先回りの準備と pagehide の続きからを入れる。作品ページの再生・続きから・トラック行、ライブラリ、Files の入口をキュー経由にし、PlaybackItem・completionScope・loop を消す。表示は今の atom に写してよい（ID 化は TASK-582.5）が、写す処理は1か所に閉じる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 再生サービスは app 層で組み立てられ、画面はメソッドを呼ぶことと状態を読むことだけをする。PlaybackItem・completionScope・入れ子の dispatch が無くなる
- [x] #2 作品ページの再生・続きから・トラック行、ライブラリの再生、Files の再生が、どれもキューを通って今と同じに鳴る
- [x] #3 作品まるごとの最後のトラックを自然に聴き終えると聴了の API が呼ばれる。単独のトラックの項目では続きからを送らない
- [x] #4 作品の切り替わりの前に次の作品の再生準備が済み、境目で準備を待たずに次が鳴る（サービスの単体テストで準備の呼び出しの時機を確かめる）
- [x] #5 pagehide で続きからを送る。root の再設定の前は記録を流しきってから停止する
- [x] #6 MediaSession が React の外で設定され、前へ・次へが3秒の規則とキューの前後に従う
- [x] #7 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
