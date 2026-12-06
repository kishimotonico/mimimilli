---
id: TASK-562
title: サーバーの作品一覧で、行ごとのファイルアクセスと検証の重複をなくす
status: To Do
assignee: []
created_date: '2026-12-06 01:37'
labels:
  - server
  - perf
dependencies: []
priority: medium
ordinal: 714000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の V1〜V5。rowToWorkListItem が validateWorkRow を呼んだあと同じ内容を組み直し（workRowMapping.ts:256-281）、1行あたり realpath 4回・stat 2回・Zod 3回がメインスレッドで同期に走る。work-ids は LIMIT なしの全該当行を同じ関数に通す（一覧と同じ除外集合にする意図は workQueryRepository.ts:375-377。除外の判定は残す）。listSummaries（全件の Zod と stat）を診断・タグ prefix 候補・スキャン完了2か所で呼ぶ。groupValueCoverVersions は値ごとに代表カバー最大4件を同期 stat する。件数・統計は SQL で数え items からは PersistentDataError の行を外すので食い違う。作品行の SELECT 列と行型が4〜6系統あり、as キャストで列の漏れが型エラーにならない。カバーの版と不整合の判定を投影時に catalog の列へ落とす方向を想定する（スキーマ変更は移行手順を ADR に残す）。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 一覧の1行あたり、カバーのファイルアクセスと Zod の検証がそれぞれ高々1回になる
- [ ] #2 値一覧・診断・タグ prefix 候補が、作品ごとのファイルアクセスなしで応答する
- [ ] #3 work-ids が全該当行の DTO を組み立てずに、一覧と同じ除外集合の ID を返す
- [ ] #4 データ不整合の作品があるとき、一覧の total・統計と表示される行数が一致する
- [ ] #5 作品行の SELECT 列と行型が一覧・要約向けの1系統にまとまり、列の追加漏れが型エラーになる
- [ ] #6 defineContract の一覧・値一覧・work-ids のテストが fixture と real の両方で通る
<!-- AC:END -->
