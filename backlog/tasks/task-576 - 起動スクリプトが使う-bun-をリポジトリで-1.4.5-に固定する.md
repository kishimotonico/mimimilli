---
id: TASK-576
title: 起動スクリプトが使う bun をリポジトリで 1.4.5 に固定する
status: To Do
assignee: []
created_date: '2026-12-08 19:18'
updated_date: '2026-12-09 07:21'
labels:
  - server
  - tooling
dependencies: []
priority: low
ordinal: 744000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ルートの package.json のスクリプト（start・dev・dev:real・preview・db など）は素の bun を呼ぶ。そのため、使われる版が PATH のグローバルの bun 次第になる。bun 1.4.5 は server の devDependencies にしか無く、ルートの node_modules/.bin には入らない。サーバーは drizzle が finalize しない文を、db.close(true) で閉じる。これは bun 1.4.5 の前提（TASK-478、1a50408f）。PATH の bun が古いと（このマシンは 1.3.14、Windows 実機も古かった）、スキャンの終わりと終了時に毎回 database is locked で落ちる。2026-12-08 に、Windows 実機のスキャンで発生。Linux でも、PATH の bun 1.3.14 で server/tests/real/scanWorker.test.ts が5件とも同じスタックで落ちることを確かめた。案: bun をルートの devDependencies へ移す（pnpm run はルートの node_modules/.bin を先に見る）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 PATH の bun が 1.4.5 より古い環境でも、ルートの pnpm スクリプト（dev:real・start・db）で起動したプロセスが bun 1.4.5 で動く
- [ ] #2 そのサーバーで、フィクスチャではない一時のデータルートを使ってスキャンが最後まで通り、終了時に database is locked が出ない
- [ ] #3 pnpm check・pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09: smoke の fixture（client/tests/smoke/fixtures.ts）も、Bun サーバーを素の bun で起動している。ここもリポジトリの bun 1.4.5 を使うようにする。
<!-- SECTION:NOTES:END -->
