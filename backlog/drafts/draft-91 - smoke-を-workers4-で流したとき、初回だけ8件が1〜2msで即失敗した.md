---
id: DRAFT-91
title: smoke を workers=4 で流したとき、初回だけ8件が1〜2msで即失敗した
status: Draft
assignee: []
created_date: '2026-12-05 15:26'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-05、TASK-552 の調査で playerDock.smoke.spec.ts と focusMode.smoke.spec.ts を workers=4・--repeat-each=6 で流したとき、同じコマンドの初回だけ 8 件が 1〜2ms で失敗し、2回目は 12/12 通過した。エラー全文は取っていない。1〜2ms で落ちる形は、テスト本体ではなく worker fixture（fixtures.ts のサーバー起動や warmUp）か起動前の失敗に見える。TASK-552 の音声クロックとは別物の可能性が高い。その後のフル smoke 2回と repeat 確認では出ていない。次に出たらエラー全文と trace を取り、どの fixture で落ちたかを確かめてからタスクにする。
<!-- SECTION:DESCRIPTION:END -->
