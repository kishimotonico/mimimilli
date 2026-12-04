---
id: TASK-551
title: 実データのDBへSQLを流す開発用コマンド pnpm db を用意する
status: Done
assignee: []
created_date: '2026-12-04 21:38'
updated_date: '2026-12-04 23:50'
labels:
  - tooling
dependencies: []
priority: low
ordinal: 699000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
手動の移行やデバッグで実データのDB（catalog / user / dlsite-cache）を触るとき、OSごとのデータルートのパス（%LOCALAPPDATA%、XDG_DATA_HOME）や worktree 専用のデータルートを自分で組み立てる必要がある。Laravel の php artisan db や Rails の dbconsole と同じく、接続先だけを解決して本物のクライアント（sqlite3）を起動するラッパーにする。SQL の解釈・結果の表示・対話シェル・読み取り専用（-readonly）は sqlite3 に任せ、自前では持たない。一度 Bun で SQL を実行する形で作ったが、bun:sqlite は1文目しか結果を返さず残りの文の位置も分からないため、自前の文の区切り判定が要り、sqlite3 と挙動もずれたので、この形に改めた。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 pnpm db <catalog|user|dlsite-cache> [sqlite3 の引数...] で、サーバーと同じ規則（dev:real と同じ worktree 専用のデータルートを含む）で解決したDBを対象に sqlite3 を起動し、残りの引数をそのまま渡す。起動前に対象のパスを出す
- [x] #2 SQL を渡さなければ sqlite3 の対話シェルになる（標準入出力を引き継ぐ）。終了コードは sqlite3 のものを返す
- [x] #3 DBファイルが無いときは sqlite3 を起動せず、パスを示して0以外で終わる（空のDBを作らない）
- [x] #4 sqlite3 が見つからないときは、入れ方（Windows は winget install SQLite.SQLite など）を案内して0以外で終わる
- [x] #5 SQL の判定・結果の整形・--write は持たない。読み取り専用は sqlite3 の -readonly に任せる
- [x] #6 パスの解決・DBファイルが無いとき・sqlite3 が無いとき・引数の受け渡しを、sqlite3 の有無に依存しないテストで押さえる。HANDOFF.md の説明を新しい使い方に合わせる
- [x] #7 pnpm check && pnpm test が通る
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
pnpm db を、サーバーと同じ規則で解決したDBを相手に sqlite3 を起動するラッパーとして追加した。SQLの実行・表示・対話シェル・-readonly は sqlite3 に任せる。初版の bun:sqlite で実行する形は文の区切り判定が要ったため作り直した。Opus・Fable のレビューを反映し、pnpm check・pnpm test 通過。Windows 実機での確認は未実施。
<!-- SECTION:FINAL_SUMMARY:END -->
