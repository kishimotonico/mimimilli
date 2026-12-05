---
id: TASK-553
title: CI の smoke ジョブが Ubuntu 26.04 で Playwright の依存を入れられず落ちるのを直す
status: To Do
assignee: []
created_date: '2026-12-05 16:05'
labels:
  - ci
  - test
dependencies: []
priority: high
ordinal: 700000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GitHub Actions の ubuntu-latest が 2026-11-07 から Ubuntu 26.04 になり、smoke ジョブの playwright install --with-deps chromium が 'Playwright does not support chromium on ubuntu26.04-x64'（Playwright 1.60.0）で落ちている（run 47454441021 ほか 11/7 以降すべて）。check-and-test は 26.04 で通っている。Playwright の新しい版が 26.04 に対応していれば版を上げ、対応していなければ smoke ジョブの runner を ubuntu-24.04 に固定する。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Playwright の最新版が ubuntu26.04 に対応しているかを確かめ、版を上げるか runner を固定するかを根拠付きで決めている
- [ ] #2 ローカルで pnpm check と フルの pnpm test:smoke が通る
- [ ] #3 push 後の CI で smoke ジョブが通る
<!-- AC:END -->
