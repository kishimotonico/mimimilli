---
id: TASK-478.4
title: Windows で POSIX 専用のテストと、本文上限の 413 が接続断になる件を片付ける
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 17:38'
updated_date: '2026-12-05 21:28'
labels:
  - ci
  - test
  - windows
dependencies: []
parent_task_id: TASK-478
priority: medium
ordinal: 704000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の Windows で、mediaIdleTimeout.test.ts が mkfifo（POSIX 専用）を使うため落ちた（coverContainment.test.ts も mkfifo を使うが今回は落ちていない）。requestBodyLimit.test.ts:19「上限を超える本文は413になる」が ECONNRESET で落ちた。Bun.serve が Windows では 413 を返す前に接続を切っている可能性（未確認）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 mkfifo を使うテストは、Windows で同じ性質を確かめる手段があればそれに書き換え、無ければ理由を添えて win32 で skip している
- [x] #2 Windows で上限超過の本文に対する挙動を確かめ、413 を返す仕様を保つか、接続断を仕様として受け入れるかを決めて実装・テストに反映している
- [x] #3 Windows の CI でこれらのテストが通る
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
413 の仕様の決定: 上限を超える本文を送るのはこのアプリの client ではない（client は上限を超える本文を送らない）。サーバーが保証するのは、上限を超える本文の宣言を受け付けず 413 で拒むことまで。本文を送信中に接続が切られて client から 413 が読めないこと（Windows の TCP で RST になる）は受け入れる。テストは Content-Length の宣言だけを送って 413 を確かめる形にする。
<!-- SECTION:NOTES:END -->
