---
id: DRAFT-98
title: 条件式を文字で打つ入力と、OR を画面で作る手段を設計する
status: Draft
assignee: []
created_date: '2026-12-07 09:39'
labels:
  - library
  - ui
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049 の後の段階。TASK-572（ライブラリの検索条件を欄の記録にし、絞り込みのバー・条件のモーダル・Ctrl+K のパレットで扱う）を終えてから設計して作る（オーナーの決定）。

TASK-572 の時点では、欄で表せない条件（条件式＝LibraryQuery.extra の条件の木）は API（POST/PUT /api/smart-folders の query.extra、POST /api/library/works などの query.extra）と URL の ex でしか作れず、画面では読み取りのチップに文（conditionSentence）で出して × で外すことだけができる。OR（「添い寝か睡眠導入」など）は画面から作れないので、次の段階の最初の候補。

決めること:
- 打つ書式と、読み戻せる文法（比べ方の記号、is null のような書き方を受けるか、値の引用と逃がし方）。今の conditionSentence は読み取り専用で、読み戻せることは約束していない
- 補完（欄の名前・タグ・値）
- 誤りの出し方（どこが読めないか）
- OR を画面で作る手段。文字の入力のほかに、条件式を画面で組む編集を持つか
- どこから開くか（条件式のチップ、条件のモーダルの「そのほか」の行など）

TASK-572 で守っている前提（これがあれば保存の形を変えずに足せる）:
- 木の述語は「欄・比べ方・値」の形で、欄の値と1対1（added{op, days}・addedYear・addedRange・played・played{op, days}・playedRange・tagUnder{path} など）。型の名前と値の書式（日付は YYYY-MM-DD、日数は整数、タグは正規化した文字列）は安定させてある
- 述語ごとの表示の書き方は conditionSentence の表1か所（chipText と共有）
- 文字で打った条件式は、読み取ったあとの木を extra に入れる。受け取ったら normalizeQuery が、いちばん外側の and の項のうち欄で書けるものを欄へ寄せる
<!-- SECTION:DESCRIPTION:END -->
