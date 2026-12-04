---
id: TASK-545.3
title: 再生履歴を消したあとの「元に戻す」が、指す先のない再開位置で失敗しないようにする
status: Done
assignee: []
created_date: '2026-12-04 06:31'
updated_date: '2026-12-04 06:45'
labels: []
dependencies: []
parent_task_id: TASK-545
priority: medium
ordinal: 679000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
対象は server の real アダプタ（userWorkStateRepository.ts・workMethods.ts）と server/tests、client の workMutations.ts（useClearPlayHistoryMutation だけ）、docs/adr/0028。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 再生履歴を消す API が返す「消す前の値」の再開位置は、作品詳細に見えていた値と同じ基準で解決したもの。指す先がなければ null
- [x] #2 real の回帰テスト: 再開位置を保存し、meta のトラックを変えて読み直し、履歴を消して戻すと、最後に再生した日時が戻る
- [x] #3 履歴を消す通信が失敗したとき、作品詳細と一覧のキャッシュを取り直す。ADR-0028 の表に反映する
- [x] #4 ADR-0028 の本文で現在形のまま残る DlsiteEditor を、現行の部品名に直す
<!-- AC:END -->
