---
id: TASK-586.9
title: キューの sessionStorage の保存の形を、作品・まとまり・行に分ける
status: Done
assignee: []
created_date: '2026-12-11 09:18'
updated_date: '2026-12-11 09:27'
labels:
  - client
  - player
dependencies: []
parent_task_id: TASK-586
ordinal: 775000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階8（設計の再レビューの N11）。保存の形だけを作品・まとまり・行の3つに分け（メモリの QueueEntry はそのまま）、版を上げる。書き込みの失敗で両方のキーを消す。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 保存の形が作品・まとまり・行に分かれ、往復の単体テストがある
- [x] #2 版が上がり、古い版は捨てる
- [x] #3 列の書き込みに失敗したら列と位置の両方のキーを、位置の書き込みに失敗したら位置のキーだけを消す（単体テスト）
- [x] #4 5,000行での保存の大きさと時間を測った数字が実装メモにある
- [x] #5 pnpm check && pnpm test が通る
<!-- AC:END -->







## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
保存の形: version 3 の works（workId・workTitle・coverVersion）・groups（groupId・startedFrom）・rows（行ごとの事実と番号参照）。encodeQueueList/decodeQueueList が QueueEntry と変換、古い版は捨てる。列の書き込み失敗は両キーを消し、位置の失敗は位置のキーだけを消す。どちらも reportError で知らせる（容量超過は1回だけ）。AC#3 は「列の書き込みに失敗したら両キーを消す」と読む。5,000行（100作品×50トラック、bun、中央値20回）: 保存の大きさ 1,852,140字 -> 1,009,838字（約45%減）、書き込み 3.89ms -> 4.58ms（変換込み、ばらつきあり）。測定: /tmp/claude-1000/s/573137399354/scratchpad/task-586.9/measure.ts
<!-- SECTION:NOTES:END -->
