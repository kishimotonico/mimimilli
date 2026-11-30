---
id: TASK-531.5
title: ネイティブ dialog のために入れた段階2の例外とテストハーネスを削除する
status: To Do
assignee: []
created_date: '2026-11-27 18:34'
updated_date: '2026-11-30 03:04'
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
- [ ] #1 `rg "HTMLDialogElement|closest\("dialog" client/src` と `rg "HTMLDialogElement.prototype" client/tests` に、ネイティブ dialog 向けの例外が残らない
- [ ] #2 削除した例外が担っていた保証（ポップオーバー・メニューの外側クリック、フォーカスが dialog に落ちる場合の扱い）を、Ark Dialog 前提のテストが担っている。削除・緩和した期待値とその行き先を報告に書く
- [ ] #3 `docs/design-system.md` と ADR-0043 から、native dialog の例外の記述が消えている
- [ ] #4 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-11-30 申し送り（TASK-531.3 から）: useDialogModal を 531.3 で削除するため、motionPopover.test.tsx と tests/smoke/harness/popover-menu.tsx の親のネイティブ dialog は 531.3 で新しい共通のダイアログ部品に書き換え、ネイティブ dialog 専用の期待値はそこで削除する。531.5 では layerContainer の dialog 分岐のコードと、残っていればネイティブ dialog のハーネスを消す
<!-- SECTION:NOTES:END -->
