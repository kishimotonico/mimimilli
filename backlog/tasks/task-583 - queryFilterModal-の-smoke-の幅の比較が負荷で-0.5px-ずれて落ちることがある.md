---
id: TASK-583
title: queryFilterModal の smoke の幅の比較が負荷で 0.5px ずれて落ちることがある
status: Done
assignee: []
created_date: '2026-12-11 03:45'
updated_date: '2026-12-11 05:57'
labels:
  - test
dependencies: []
priority: low
ordinal: 762000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
feat/play-queue のフル smoke（2026-12-11）で queryFilterModal.smoke.spec.ts:27「幅 400 で、操作の枠は左端・幅・高さがそろい…」が、幅 139.48 と期待値 140 の 0.52px のずれで1回落ちた。単独で --repeat-each 3 では 12/12 通る。小数の丸めか描画待ちの不足。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 原因（丸めか描画の待ち）を特定し、比較を許容幅つきにするか待ちを足して、フル smoke で再現しないことを確かめる
<!-- AC:END -->
