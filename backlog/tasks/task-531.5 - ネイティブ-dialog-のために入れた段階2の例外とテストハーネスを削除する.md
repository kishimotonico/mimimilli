---
id: TASK-531.5
title: ネイティブ dialog のために入れた段階2の例外とテストハーネスを削除する
status: Done
assignee: []
created_date: '2026-11-27 18:34'
updated_date: '2026-11-30 06:50'
labels:
  - ui
dependencies:
  - TASK-531.4
parent_task_id: TASK-531
priority: medium
ordinal: 661000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
S4.3b のあと、native dialog のために TASK-529 で入れた分岐は到達しなくなる。削除して、ADR-0043 の「それまでの間」の例外の記述も現在の状態に直す。設計: doc-13。
範囲: `layer/layerDom.ts` の `layerContainer` の dialog 分岐（ポップオーバーの content 内への分岐は残す。`OPEN_LAYER_SELECTOR` は Ark Dialog の `onInteractOutside` が使い続けるので残す）、`MotionPopover` の `HTMLDialogElement` 判定、`layerEvents.ts`・`layerPositioning` のコメントのうち native dialog に触れるもの、`tests/unit/motionPopover.test.tsx` の native dialog ハーネス、`tests/smoke/harness/popover-menu.tsx` と `popoverMenu.smoke.spec.ts` の dialog 前提、`design-system.md` の top layer 前提の記述。
対象外: 実装の追加。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `rg "HTMLDialogElement|closest\("dialog" client/src` と `rg "HTMLDialogElement.prototype" client/tests` に、ネイティブ dialog 向けの例外が残らない
- [x] #2 削除した例外が担っていた保証（ポップオーバー・メニューの外側クリック、フォーカスが dialog に落ちる場合の扱い）を、Ark Dialog 前提のテストが担っている。削除・緩和した期待値とその行き先を報告に書く
- [x] #3 `docs/design-system.md` と ADR-0043 から、native dialog の例外の記述が消えている
- [x] #4 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-11-30 申し送り（TASK-531.3 から）: useDialogModal を 531.3 で削除するため、motionPopover.test.tsx と tests/smoke/harness/popover-menu.tsx の親のネイティブ dialog は 531.3 で新しい共通のダイアログ部品に書き換え、ネイティブ dialog 専用の期待値はそこで削除する。531.5 では layerContainer の dialog 分岐のコードと、残っていればネイティブ dialog のハーネスを消す

実装担当（2026-11-30）: layerContainer の dialog 分岐、MotionPopover の HTMLDialogElement 判定、layerEvents・player-dock.css のコメント、ADR-0043 の『置き換えるまで』を削除。ハーネスとテストの親は 531.3 で DialogLayer 化済み。MotionPopover の判定は Ark の content に置き換えず削除（実ブラウザで作品編集のダイアログの余白を押しても、条件の有無に関わらずタグを追加ボタンへ戻る 3/3 ずつ）。AC4 の check・unit は通過、smoke は popoverMenu を単独で通過（フル test/smoke は統括）

2026-11-30 フル検証（04bb0324、omp）: pnpm check && pnpm test 成功（server 144ファイル・1383件、client 204ファイル・1827件）。smoke は 78 passed・2 failed で、2件とも openApp の ERR_NETWORK_CHANGED で ip monitor の付け直し（15:47:33・15:47:43）と重なる。popoverMenu.smoke.spec.ts と dialogFocus.smoke.spec.ts は passed。常駐レビュー（Opus）は要修正0。SmartFolderDialogHost.test.tsx の保存中の Esc がネイティブ dialog の cancel を送って空振りしていた件は、pressEscape に置き換える。ダイアログの中でポップオーバーを開いたまま余白を押すとフォーカスが content に残る件は、ダイアログの中に残り BODY に落ちないので対応なし（今回の削除で挙動は変わっていない）

2026-11-30 4e455642 で SmartFolderDialogHost.test.tsx の保存中の Esc を pressEscape に置き換え、保存中でなければ閉じる対照を足した（dialog へ cancel・close を送るテストはほかに無し）。AC4 は 04bb0324 のフル検証と合わせて満たしたと判断した
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
ネイティブ dialog のために入れた layerContainer の dialog 分岐と MotionPopover の HTMLDialogElement 判定を削除し、layerEvents.ts・player-dock.css のコメントと ADR-0043 の記述を Ark の Dialog 前提に直した。ダイアログの中から開いたポップオーバーとメニューが body へ出る unit を足し、ネイティブ dialog の cancel を送って空振りしていたテストを pressEscape に置き換えた。検証: 実ブラウザ各3回、常駐レビュー（要修正0）、pnpm check && pnpm test 成功、smoke はアドレスの付け直しと重なる失敗のみ。統合ブランチ（4e455642）へ取り込み済み
<!-- SECTION:FINAL_SUMMARY:END -->
