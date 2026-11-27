---
id: TASK-531.6
title: トーストをダイアログの上で操作できる形にし、top layer への付け替えを無くす
status: To Do
assignee: []
created_date: '2026-11-27 18:34'
labels:
  - ui
dependencies:
  - TASK-531.3
parent_task_id: TASK-531
priority: medium
ordinal: 662000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ダイアログが top layer を使わなくなると、dialog 内ポータルの付け替えは要らなくなる。ダイアログの上で押せる手当ては S4.3a で入れた `persistentElements`（トースト本体）。ここでは top layer（`popover="manual"`・`showPopover`）をやめて z 60 の fixed の host にする。Ark の Toast には今は載せず（設計書 §6）、ADR-0043 に今は載せない理由と見直しの余地を書く。設計: doc-13。
範囲: `Toast.tsx`、`GlobalToast.tsx`、`useToast.ts`、`toastRequestsAtom`、関連テスト、`showPopover` をモックするテスト（DlsiteEditor、DlsiteJobRuntime、ScanRuntime、usePlayer、`tests/unit/setup.ts`）。優先順位・破棄・寿命・hover と focus の一時停止・`requestKey`・`dismissOnUnmount` の規則は保つ。
対象外: `useToast` の呼び出し側19ファイル（API を変えない限り触らない）、文言・種別・見た目の変更。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `popover` 属性と `showPopover`・`hidePopover` の呼び出しが無く、host は z 60 の fixed。`rg "<Toast\b" client/src` が `GlobalToast.tsx` だけを指す
- [ ] #2 ダイアログ表示中に、トーストが最前面で、操作ボタンと閉じるが押せる。トーストの左右の高さでダイアログのボタンと backdrop が通常どおり反応する（実ブラウザで確認）
- [ ] #3 トーストの位置はダイアログの有無で変わらず、再生バーが出ていれば（`aboveDock`）その高さ＋12px、無ければ下から20px。出入りの動き（reduced-motion でも opacity を止めない）が現行どおり
- [ ] #4 表示の規則が現行どおり: 単一スロット、error > action > notice、選ばれなかった要求は即時破棄して `onDismiss`、error は自動消滅しない、通常5秒・action 付き10秒、hover と focus で一時停止して残り時間から再開、同じ文面の再通知は別タイマー
- [ ] #5 `Toast.test`・`useToast.test`・`globalErrorToast.test` が同じ保証を持ち、`showPopover` のスパイ・モックが全テストから消えている。ADR-0043 と design-system.md の Toast の記述が実装と一致している
- [ ] #6 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->
