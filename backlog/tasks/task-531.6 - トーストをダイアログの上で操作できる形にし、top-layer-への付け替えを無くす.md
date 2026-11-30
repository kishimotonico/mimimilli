---
id: TASK-531.6
title: トーストをダイアログの上で操作できる形にし、top layer への付け替えを無くす
status: Done
assignee: []
created_date: '2026-11-27 18:34'
updated_date: '2026-11-30 07:16'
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
- [x] #1 `popover` 属性と `showPopover`・`hidePopover` の呼び出しが無く、host は z 60 の fixed。`rg "<Toast\b" client/src` が `GlobalToast.tsx` だけを指す
- [x] #2 ダイアログ表示中に、トーストが最前面で、操作ボタンと閉じるが押せる。トーストの左右の高さでダイアログのボタンと backdrop が通常どおり反応する（実ブラウザで確認）
- [x] #3 トーストの位置はダイアログの有無で変わらず、再生バーが出ていれば（`aboveDock`）その高さ＋12px、無ければ下から20px。出入りの動き（reduced-motion でも opacity を止めない）が現行どおり
- [x] #4 表示の規則が現行どおり: 単一スロット、error > action > notice、選ばれなかった要求は即時破棄して `onDismiss`、error は自動消滅しない、通常5秒・action 付き10秒、hover と focus で一時停止して残り時間から再開、同じ文面の再通知は別タイマー
- [x] #5 `Toast.test`・`useToast.test`・`globalErrorToast.test` が同じ保証を持ち、`showPopover` のスパイ・モックが全テストから消えている。ADR-0043 と design-system.md の Toast の記述が実装と一致している
- [x] #6 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-11-30 前提の更新: ダイアログの上でトーストを押せる手当ては、531.3 で persistentElements でなく DialogLayer の onInteractOutside（target がトースト本体の中なら外側として扱わない）とトースト本体の pointer-events-auto のクラスになった。確認の回数は各3回

実装担当（2026-11-30）: Toast は z-[60] の fixed の host（popover 属性・showPopover なし）。実ブラウザ: ダイアログ表示中のトーストのボタンを押すとトーストだけ消える（3/3）、トーストの帯の高さで backdrop を押すとダイアログが閉じる（2/2、3回目は準備の失敗）、帯の位置は dock なしで下から20px・dock ありで 84px（72+12）。未確認: reduced-motion の実ブラウザ（media 指定後も約150msのフェードが見えた。エミュレーションの効きを確認できていない。unit は通過）、帯の高さでのダイアログのボタン

2026-11-30 フル検証（4b3f97a8、omp）: pnpm check && pnpm test 成功（server 144ファイル・1383件、client 204ファイル・1828件）。smoke は 67 passed・13 failed で、13件とも ERR_NETWORK_CHANGED の注記付きで ip monitor の付け直しと重なる（warmUp か openApp で止まり、断言に届いていない）。トーストの除外と元に戻すは saveSearch:84・sidebarEdit:49・library:678 が passed。常駐レビュー（Opus）は要修正0・確認したい0で、軽微3件（テストの題名、空の beforeEach、割り込みのテストに二重に出ない断言）を修正中。dialogFocus と unregisteredDlsite:148 は単独で流し直す。AC2 の帯の高さのダイアログのボタンと AC3 の reduced-motion は検証担当が確認中

2026-11-30 b9e87eb3 でレビューの軽微3件（テストの題名、空の beforeEach、割り込みのテストに二重に出ない断言）を修正。dialogFocus.smoke.spec.ts 3/3、unregisteredDlsite.smoke.spec.ts:148 1/1 を単独で通過。実ブラウザ（各3回）: トーストの帯の高さのダイアログのボタン（スキャンの方法）を押すとメニューが開き、トーストは残る 3/3。位置は再生バーなしで下から20px、ありで 72+12px。reduced-motion（matchMedia が true）ではトーストの opacity も y も途中値なしで即出入りする。変更前（f7abf6d0）でも同じで、useMotionVariants.ts の timing() が reduce のとき opacity を含めて duration を0にするアプリ共通の方針のため。AC3 の「reduced-motion でも opacity を止めない」の書き方は今の方針と合っていないが、条件の「現行どおり」は満たす。AC6 は 4b3f97a8 のフル検証と合わせて満たしたと判断した
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
トーストを top layer（popover=manual・showPopover）から、body 直下の z 60 の fixed・pointer-events-none の host に移し、ダイアログの中への付け替え（useTopmostOpenModalDialog）の残りと showPopover のモックを全テストから消した。表示の規則（単一スロット、error > action > notice、即時破棄、寿命、hover と focus の一時停止、requestKey、dismissOnUnmount）と見た目は変えていない。ダイアログの上で押せるのは DialogLayer の onInteractOutside とトースト本体の pointer-events-auto。ADR-0043 に Ark の Toast に今は載せない理由と見直しの余地（DRAFT-89）を書いた。検証: 実ブラウザ各3回、常駐レビュー（要修正0）、pnpm check && pnpm test 成功、smoke はアドレスの付け直しと重なる失敗のみ。統合ブランチ（b9e87eb3）へ取り込み済み
<!-- SECTION:FINAL_SUMMARY:END -->
