---
id: TASK-580
title: サーバーの起動時に bun の版を確かめ、リポジトリの版と違えば理由を出して止まる
status: To Do
assignee: []
created_date: '2026-12-10 14:56'
labels:
  - server
  - tooling
dependencies: []
priority: medium
ordinal: 747000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-576 で bun 1.4.5 をルートの devDependencies（pnpm-workspace.yaml の catalog）に固定した。ただし pnpm install していない作業ツリーや、bun を直接打った起動では、PATH の古い bun（このマシンは 1.3.14）で黙って起動し、スキャンの終わりや終了時に database is locked で落ちる。サーバーは db.close(true) の前提が bun 1.4.5 にある。起動時に Bun.version を確かめ、catalog の版と違えば、版と直し方（pnpm install、pnpm exec bun）を出して止める。Windows ネイティブの実機でも同じに動くこと。フォールバックや警告だけで続行はしない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 PATH の bun が catalog の版と違う状態で server を起動すると、両方の版と直し方を出して、0 以外で終わる
- [ ] #2 catalog の版の bun（pnpm 経由のスクリプト）では、今どおり起動する
- [ ] #3 期待する版の正が1か所（pnpm-workspace.yaml の catalog）で、サーバーのコードに版の数字を重ねて書いていない
- [ ] #4 pnpm check・pnpm test が通る
<!-- AC:END -->
