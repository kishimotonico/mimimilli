---
id: TASK-556
title: Bun 1.4.5 で、1.3.14 の不具合を前提にした決定が今も要るかを確かめる
status: To Do
assignee: []
created_date: '2026-12-05 21:08'
updated_date: '2026-12-05 23:05'
labels:
  - server
  - test
dependencies: []
priority: low
ordinal: 708000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bun を 1.4.5 に上げた（TASK-478.1）。ADR-0022 は、Windows の Promise rejection 追跡の誤検出を Bun 1.3.14 の不具合と見て「更新による回避先は無い」を根拠にしている。1.4.5 でも要るかを確かめる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ADR-0022 の再現手順を Bun 1.4.5 で流し、誤検出が残るかを確かめて ADR を現状に合わせている
<!-- AC:END -->
