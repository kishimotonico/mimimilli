---
id: TASK-582.13
title: キューのパネルの閉じる判定と Esc の順、プレイヤーの口の形を整える
status: Done
assignee: []
created_date: '2026-12-11 01:17'
updated_date: '2026-12-11 02:59'
labels:
  - player
  - architecture
dependencies:
  - TASK-582.12
parent_task_id: TASK-582
priority: high
ordinal: 760000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計レビュー指摘10・13・14。パネルを閉じない場所を他部品のクラス名で持ち、Esc の優先を listener の段（document か window）で決めている。ドロワーの幅が CSS と定数の二重持ち。見出しの開閉の鍵が先頭の項目 ID。PlaybackService の画面向けと組み立て向けの口が同じ型。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 閉じない場所は相手側が data- 属性で名乗り、useQueuePanelDismiss からほかの部品のクラス名が消える
- [x] #2 Esc を受ける面の重なり順が1か所で決まり、メニュー → パネル → 集中モードの順が smoke で確かめられる
- [x] #3 ドロワーの幅が CSS 変数1つになり、ポップアップのよけはそこから読む
- [x] #4 作品まるごとのまとまりの見出しの開閉の鍵が groupId になり、先頭の行を外しても閉じたまま。使われなくなった鍵は残らない
- [x] #5 画面が受け取るサービスの型が画面向けの操作だけになり、restore・workChanged・flush・registerDrain・destroy・subscribe は組み立てだけが持つ
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
