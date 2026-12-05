---
id: TASK-478.1
title: Windows で server のテストの一時ディレクトリ削除が SQLite のファイルを開いたままで EBUSY になるのを直す
status: To Do
assignee: []
created_date: '2026-12-05 17:37'
labels:
  - ci
  - test
  - windows
dependencies: []
parent_task_id: TASK-478
priority: high
ordinal: 701000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の check-and-test-windows で、server のテスト 71 errors のほぼ全部が EBUSY: resource busy or locked, rm '...\Temp\mimimilli-*'（server/tests/helpers/testDirectory.ts:19 の runClosersSafely）。fail になったのは scanCandidatesDlsiteContract の real 13件、dlsite.test.ts:1367、dbSeparation.test.ts:99（catalog.close() のあと最初の real adapter が同じ DB を開いたまま rmSync）など約15件。Linux は開いたままでも unlink できるので顕在化していなかった。bun:sqlite の close() がハンドルを閉じ切れていないのか、テストの後片付けの順序かは未切り分け。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Windows 上で openDb→close→削除の最小実験と計装で、EBUSY の原因（close の漏れ／閉じる順序）が証拠付きで実装メモにある
- [ ] #2 原因に応じてアプリの close かテストの後片付けの順序を直し、削除の再試行で隠していない
- [ ] #3 Windows の CI で server のテストに EBUSY が出ない
<!-- AC:END -->
