---
id: TASK-551
title: 実データのDBへSQLを流す開発用コマンド pnpm db を用意する
status: To Do
assignee: []
created_date: '2026-12-04 21:38'
labels:
  - tooling
dependencies: []
priority: low
ordinal: 699000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
手動の移行やデバッグで実データのDB（catalog / user / dlsite-cache）へSQLを流すとき、今は sqlite3 CLI とOSごとのデータルートのパス（%LOCALAPPDATA%、XDG_DATA_HOME）を自分で組み立てる必要がある。Windows では sqlite3 が入っていないことが多く、cmd と PowerShell の引用符の違いでも失敗する。サーバーと同じ Bun と resolveDataPaths（server/src/adapters/real/dataRoot.ts）でパスを解決する非対話のコマンドを用意する。対話型のシェルは作らない。ADR の手動手順は純粋なSQLのままでよく、このコマンドは道具の1つとして使う。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm db <catalog|user|dlsite-cache> "<SQL>" で、resolveDataPaths と既存の環境変数の上書きに従って解決したDBへ1文のSQLを流せる。実行前に対象DBのパスを出す
- [ ] #2 既定は読み取り専用で開き、書き込みは --write を付けたときだけ許す。読み取り専用で書き込みを試みたときは --write が要ることを伝えて失敗する
- [ ] #3 行を返すSQLは結果を表の形で出し、行を返さないSQLは変更件数を出す
- [ ] #4 DB名の誤り・引数不足・SQLのエラー・DBファイルが無いときは、用法か原因を出して0以外で終わる。存在しないDBファイルを新しく作らない
- [ ] #5 一時DBに対するテストで上の挙動を押さえる。実データのDBには触れない
- [ ] #6 開発者向けの文書に使い方を短く足す
- [ ] #7 pnpm check && pnpm test が通る
<!-- AC:END -->
