---
id: DRAFT-89
title: 'server の全体テストで、まれに Bun が node:assert の読み込み中に EEXIST: epoll_ctl を出して無関係のテストが落ちる'
status: Draft
assignee: []
created_date: '2026-12-04 21:53'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-05、TASK-551 のブランチで pnpm test（run-p で server と client を並列）を流したとき、server 側が 2 fail / 4 errors になった。落ちたのは tests/inFlightRequestGate.test.ts などで、テストに入る前の node:assert/strict の読み込みで Bun 内部の WriteStream が 'EEXIST: file already exists, epoll_ctl' を投げ（internal:util/colors → internal:fs/streams）、続けて 'Cannot call test() after the test run has completed' になった。差分は server/src/dbCli.ts の追加だけで無関係。直後に pnpm test:server を単独で流すと 1449 pass / 0 fail。再現条件（並列負荷・Bun の版・stdout の扱い）は未調査。ログ: /tmp/claude-1000/s/777810516191/scratchpad/test551.log（消えている可能性あり）。
<!-- SECTION:DESCRIPTION:END -->
