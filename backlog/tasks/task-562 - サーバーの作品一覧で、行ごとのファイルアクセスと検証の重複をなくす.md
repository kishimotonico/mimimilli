---
id: TASK-562
title: サーバーの作品一覧で、行ごとのファイルアクセスと検証の重複をなくす
status: Done
assignee: []
created_date: '2026-12-06 01:37'
updated_date: '2026-12-06 08:44'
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
- [x] #1 一覧の1行あたり、カバーのファイルアクセスと Zod の検証がそれぞれ高々1回になる
- [x] #2 値一覧・診断・タグ prefix 候補が、作品ごとのファイルアクセスなしで応答する
- [x] #3 work-ids が全該当行の DTO を組み立てずに、一覧と同じ除外集合の ID を返す
- [x] #4 データ不整合の作品があるとき、一覧の total・統計と表示される行数が一致する
- [x] #5 作品行の SELECT 列と行型が一覧・要約向けの1系統にまとまり、列の追加漏れが型エラーになる
- [x] #6 defineContract の一覧・値一覧・work-ids のテストが fixture と real の両方で通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
実装完了（5コミット）。移行後に通常スキャンを1回実行する（ADR-0047）。ローカル bun 1.3.14 は files DB のテストで database is locked になるため、CI と同じ bun 1.4.5 で検証した

DRAFT-94 への申し送り（最終レビューから）: 投影の列を書いたら refreshIntegrity で再検証する規則（ADR-0047）は呼ぶ側の責任で、書き込みの部品（upsertWorkCatalog・markWorkError）が public のまま2つのクラスにまたがっている。tracks.duration_sec のように書く経路が増えるとき、『書き込みの部品は公開用のスコープ（触った ID を集めて最後に再検証する）の中でしか呼べない』形にするかを一緒に決める
<!-- SECTION:NOTES:END -->
