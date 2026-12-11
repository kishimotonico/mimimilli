---
id: TASK-582.5
title: プレイヤーの表示を ID と詳細キャッシュから読む形にする
status: Done
assignee: []
created_date: '2026-12-10 17:50'
updated_date: '2026-12-10 20:13'
labels:
  - player
dependencies:
  - TASK-582.4
parent_task_id: TASK-582
priority: medium
ordinal: 752000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
バー・ポップアップ・集中モード・MediaSession・PlaybackArtwork が、いま再生中を返す selector 1つと作品の詳細キャッシュから読むようにする。作品のコピー（currentWork）をやめ、前後へ移れるかの式をまとめる。キャッシュに無い間は項目の label を使う。作品ページの再生中の行を (workId, trackId) で照合する。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 currentWork と、再生を始めたときの作品のコピーが無くなる
- [x] #2 前後へ移れるかの式が selector 1か所だけにある
- [x] #3 再生中に作品のタイトルとカバーを変えると、バー・ポップアップ・集中モードの表示に出る（smoke）
- [x] #4 詳細キャッシュに無い作品の項目では label のトラック名・作品名が出る（単体テスト）
- [x] #5 作品ページで再生中の行が (workId, trackId) で決まり、別の作品の同じ位置の行は再生中にならない（単体テスト）
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
