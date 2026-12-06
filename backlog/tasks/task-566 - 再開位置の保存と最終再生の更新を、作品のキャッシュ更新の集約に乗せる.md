---
id: TASK-566
title: 再開位置の保存と最終再生の更新を、作品のキャッシュ更新の集約に乗せる
status: To Do
assignee: []
created_date: '2026-12-06 01:38'
updated_date: '2026-12-06 12:31'
labels:
  - player
  - library
dependencies:
  - TASK-557
priority: medium
ordinal: 718000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の PL4。saveResumePosition（5秒ごと・一時停止・トラック切り替え）と updateLastPlayed（トラックのロードごと）は送りっぱなしでキャッシュを触らない。聴了のリセットだけ features/player が queryClient.setQueryData(WORK_QUERY_KEYS.detail(...)) で詳細キャッシュを直接書き、ADR-0028 の「変更後の必須キャッシュ更新は workCacheUpdates が持つ」から外れている。作品ページを開いたまま再生・一時停止すると、続きから X:XX・トラック行の再開・進捗バー・最終再生日時が再生開始時の値のまま残る。TASK-557（再開位置が壊れない）の後に着手する。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 これらのキャッシュ更新が entities/work の workCacheUpdates にあり、features/player が詳細キャッシュを直接書かない
- [ ] #2 一覧を取り直すかどうかの方針を決め、ADR-0028 の表に再開位置・最終再生の行がある
- [x] #3 再開位置の保存（一時停止・停止・トラック切り替え・聴了など節目のもの。再生中5秒ごとの保存は除く）・最終再生の更新のあと、作品ページの続きから・進捗・最終再生日時が開き直さずに新しい値になる
<!-- AC:END -->
