---
id: TASK-572.6
title: チップと条件式の文言を QUERY_FIELD_UI と conditionSentence の表にする
status: Done
assignee: []
created_date: '2026-12-07 09:34'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - client
dependencies:
  - TASK-572.3
parent_task_id: TASK-572
priority: medium
ordinal: 730000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.3（TASK-572.5・TASK-572.7 と並行できる。TASK-572.7 がこのタスクの文言を使う）。画面に見える変化はない。

チップと条件式の文言を client の1か所の表にする。文言は client に置き、shared に画面の言葉を入れない。

- client/src/entities/library/queryFields.ts に QUERY_FIELD_UI: Record<QueryField, {…}> の型を決め、このタスクでは label と chipText を置く（ChipEditor・FormRow・toUrl・fromUrl・sidebarIcon は使うタスクで足す）。extra の label は「条件式」、chipText は conditionSentence
- client/src/entities/library/conditionSentence.ts の conditionSentence(condition)。述語の書き方は述語ごとの表1つに置き、chipText と共有する

チップの文言（どれも「種類: 値」。コロンの後ろに半角の空白1つ）:
- タグ（含む）は値札で頭を省き、タグの文字列だけ（`癒し`・`cv/霧島レイ`・パターン `cv/*`）。NOT は `タグ: ASMR`（セルは部品側）
- キーワードは頭が虫眼鏡で `耳かき -雨`（formatKeyword の文字列）
- 追加日: `追加日: 7日以内`・`追加日: 30日より前`・`追加日: 2024年`・`追加日: 2026/12/01〜2026/12/07`（始めだけ `2026/12/01〜`、終わりだけ `〜2026/12/07`）。日数が365の倍数なら `1年以内`・`1年より前`
- 最終再生: `最終再生: 7日以内`・`30日より前`・日付の範囲・`あり`・`なし`
- 長さ: `長さ: 〜20分`・`長さ: 60分〜`・`長さ: 20〜60分`（下限と上限が同じでも `20〜20分`）。不等号は使わない
- お気に入り・エラー: `お気に入り: あり／なし`・`エラー: あり／なし`
- 日付は YYYY/MM/DD

条件式の文（conditionSentence）:
- 述語はチップと同じ「種類: 値」。タグは `タグ: cv/霧島レイ`・`タグ: cv/*`、語は `キーワード: 耳かき`、タグの否定は `not タグ: ASMR`
- 演算子は小文字の and・or・not
- かっこは要るところだけ: 子が親と違う and・or なら囲む（`a or (b and c)`）、同じ演算子の子は親に畳む、not の下が and・or なら囲む、not の下が述語1つなら囲まない
- あり・なしの否定は反対の値（not(bookmarked) は `お気に入り: なし`、not(played) は `最終再生: なし`）。二重否定を作らない。期間の否定は `not 最終再生: 30日以内`（日付の無い作品を含むので `30日より前` とは書かない）
- 長さの秒は60の倍数なら分、そうでなければ分と秒（sec 90 は `長さ: 1分30秒〜`、sec 45 は `長さ: 45秒〜`）
- 日付の述語は欄の値と1対1なので、チップと同じ文言になる
- 文字の入力の文法は後で別に設計する。この文は読み取り専用で、読み戻せることは約束しない
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 全部の欄の全部の値の形について chipText の文言を単体テストで確かめる（365の倍数の日数、片側の日付の範囲、20〜20分を含む）
- [x] #2 conditionSentence のかっこの規則（親と違う子、同じ演算子の畳み、not の下の and・or と述語1つ）を単体テストで確かめる
- [x] #3 not(bookmarked)・not(played)・not(hasError) が反対の値で書かれ、not(played{op: within}) が not 最終再生: N日以内 になる
- [x] #4 分で割り切れない長さの秒が分と秒で書かれる
- [x] #5 QUERY_FIELD_UI が Record<QueryField, …> で、chipText と conditionSentence が述語の書き方の表を共有している
- [x] #6 pnpm check と pnpm test が通る
<!-- AC:END -->
