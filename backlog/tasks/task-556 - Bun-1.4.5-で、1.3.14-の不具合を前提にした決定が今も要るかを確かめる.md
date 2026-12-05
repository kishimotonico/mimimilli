---
id: TASK-556
title: Bun 1.4.5 で、1.3.14 の不具合を前提にした決定が今も要るかを確かめる
status: To Do
assignee: []
created_date: '2026-12-05 21:08'
labels:
  - server
  - test
dependencies: []
priority: low
ordinal: 708000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bun を 1.4.5 に上げた（TASK-478.1）。1.3.14 の不具合を前提にした決定が2つある: ADR-0022（Windows の Promise rejection 追跡の誤検出が最有力仮説、更新による回避先が無い）と、TASK-255 で server のテストを --parallel から逐次に戻したこと（複数 test worker が開始前に停止）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ADR-0022 の再現手順を Bun 1.4.5 で流し、誤検出が残るかを確かめて ADR を現状に合わせている
- [ ] #2 server のテストの並列実行が Bun 1.4.5 で止まらずに完了するかを確かめ、結果に応じて実行方式を決めている
<!-- AC:END -->
