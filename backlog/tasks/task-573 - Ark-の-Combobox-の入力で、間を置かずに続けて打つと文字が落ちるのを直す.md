---
id: TASK-573
title: Ark の Combobox の入力で、間を置かずに続けて打つと文字が落ちるのを直す
status: To Do
assignee: []
created_date: '2026-12-07 15:48'
labels:
  - client
dependencies: []
priority: medium
ordinal: 741000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-572.11 の調査で分かった（2026-12-07）。jsdom で userEvent.type を遅延 0 で使うと、入力の値が a → as → asm → asr となり、4文字目が3文字目を上書きする。既存の TagCombobox（asmrxyz → asmxz）と、572.11 の AddTagButton の両方で起きる。打鍵に 20ms の間を置くと落ちない。Ark の Combobox の inputValue と、こちらの制御の値の同期が、描画より速い連続入力で食い違うと見ている（未確認）。人の打鍵の速さ、貼り付け、IME の確定で起きるかは未確認。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 連続入力（userEvent.type 遅延 0）で TagCombobox と AddTagButton の値が打った文字列と一致する単体テストがある
- [ ] #2 原因（どの値の同期で落ちるか）が計装で確かめられ、実装メモに残っている
- [ ] #3 572.11 の FilterChipBand.test.tsx の打鍵の遅延 20ms を外しても通る
<!-- AC:END -->
