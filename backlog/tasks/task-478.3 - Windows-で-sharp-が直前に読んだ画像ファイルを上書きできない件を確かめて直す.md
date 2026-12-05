---
id: TASK-478.3
title: Windows で sharp が直前に読んだ画像ファイルを上書きできない件を確かめて直す
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 17:38'
updated_date: '2026-12-05 21:27'
labels:
  - ci
  - test
  - windows
dependencies: []
parent_task_id: TASK-478
priority: high
ordinal: 703000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の Windows で thumbnail.test.ts:188,203 と thumbnailGc.test.ts:74 が、sharp(...).toFile(cover.jpg) の 'unable to open for write ... Invalid argument' で落ちた。直前に同じファイルからサムネイルを作っている。libvips が入力ファイルを開いたまま保持している可能性（未確認）。本番の server/src/adapters/real/thumbnailCache.ts:69 も sharp(sourceAbsolutePath) なので、Windows で利用者がカバー画像を差し替えられない不具合になっているかもしれない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Windows 上で、サムネイル生成のあと元画像を上書き・削除できるかを確かめ、本番に影響があるかが実装メモにある
- [x] #2 影響があれば本番のサムネイル生成が元画像を掴みっぱなしにしない形になっている
- [x] #3 Windows の CI で thumbnail 系のテストが通る
<!-- AC:END -->
