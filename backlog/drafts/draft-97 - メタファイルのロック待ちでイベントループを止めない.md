---
id: DRAFT-97
title: メタファイルのロック待ちでイベントループを止めない
status: Draft
assignee: []
created_date: '2026-12-06 11:47'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
real/meta.ts の withMetaPathLock は Atomics.wait の 10ms ループで最大5秒、同期でサーバー全体を止める（meta.ts:157-190）。一括タグ操作がロック待ちの時間切れを failedIds にして続行するようになり（TASK-564）、ロックが残った作品が複数あると待ちが重なる（mtime から10秒で奪えるので上限はおよそ10秒）。ロック待ちを非同期にする、または一括の中で一度時間切れが起きたら残りは待たない形を検討する
<!-- SECTION:DESCRIPTION:END -->
