---
id: TASK-572.13
title: 値一覧の上にも絞り込みのバーを出し、見出しの欄を「〇〇を探す」にする
status: To Do
assignee: []
created_date: '2026-12-07 09:36'
updated_date: '2026-12-07 16:46'
labels:
  - library
  - client
  - ui
dependencies:
  - TASK-572.11
parent_task_id: TASK-572
priority: medium
ordinal: 737000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.11（TASK-572.12 と並行できる）。

値一覧の上にも同じ絞り込みのバーを出す。

- バーの条件を値と件数に効かせる（ADR-0041 のまま）。値を選んだあとの作品一覧の件数と一致する。「癒し」を足せば、癒しの作品に出ている CV と件数になる
- 値を押すと作品一覧へ進み、選んだ値はバーの先頭のチップになる。値一覧へ戻ってもバーの条件は保つ
- キーワードの欄がバーに無いので、値一覧の上で文字を打てる欄は見出しの欄（GroupValueList.tsx の .mll-vsearch）だけになる。route にも URL にも載せない（今と同じ）
- 見出しの欄の文言（placeholder と aria-label）を `${groupByLabel}を絞り込み` から `${groupByLabel}を探す`（「CVを探す」）に変える。「絞り込み」はバーとモーダルの名前になるため
- ソートのボタンは値のソートの名前（「件数 ↓」「名前 ↑」「年 ↓」）
- 値一覧が絞り込みで0件のときの「『すべて』で探す」は今の挙動を保つ
- design-system.md の値一覧の記述を合わせる
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 値一覧でバーにタグを足すと値と件数が絞られ、値を選んだあとの作品一覧の件数と一致する
- [x] #2 値を選んで作品一覧へ進み、値一覧へ戻ってもバーの条件が残っている
- [x] #3 見出しの欄の placeholder と aria-label が「CVを探す」の形になっている
- [ ] #4 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->
