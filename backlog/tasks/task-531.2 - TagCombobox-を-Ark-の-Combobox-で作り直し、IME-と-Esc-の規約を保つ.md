---
id: TASK-531.2
title: TagCombobox を Ark の Combobox で作り直し、IME と Esc の規約を保つ
status: To Do
assignee: []
created_date: '2026-11-27 18:33'
labels:
  - ui
dependencies:
  - TASK-531.1
  - TASK-529.4
parent_task_id: TASK-531
priority: high
ordinal: 658000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ダイアログの置き換えの前に、自作の Esc 処理（`stopPropagation` 前提）を Ark の層に載せる（ADR-0043）。
設計: doc-13。
範囲: `shared/ui/TagCombobox.tsx` とテスト、呼び出し3ファイル（`TagAddPopover`、`RegisterWorkDialog` ほか。529.4 統合後の構成）。候補生成の純関数 `getTagComboboxOptions` は残す。呼び出し元の無い `TagComboboxHandle.commitPendingInput` は削除する。リストの退出は `layerScale`。タグのポップオーバーが持つ Esc の例外（`onEscapeKeyDown: preventDefault`）は、Ark の層に任せられるなら削除する。
対象外: ダイアログの置き換え、`useInlineEditKeyDown` の IME（TASK-494）。
開閉は `open` を制御し（`wantOpen && 候補あり`）、Ark の props は `inputBehavior: "autohighlight"`、`selectionBehavior: "clear"`、`allowCustomValue: true`、`openOnChange: true`、`positioning` は `layerPositioning`。リストのポータル先はメニューと同じ `layerContainer` に従う（ネイティブ dialog の中ならその dialog、ポップオーバーの中ならその content、それ以外は body）。z 50 はメニューと同じクラス。`onCancel` は必須にする。`layerDom.ts` の `OPEN_LAYER_SELECTOR` にコンボボックスの content を足す（S4.2 の間は `useDialogModal` の backdrop のガードが、S4.3a からは Ark Dialog の `onInteractOutside` が使う）。
注記: AC5 の backdrop は「層だけ閉じる」（全層共通）。S4.2 の時点のネイティブ dialog では、`useDialogModal` のガードが上の `OPEN_LAYER_SELECTOR` で効く。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `TagCombobox` が Ark の Combobox になり、自前の Esc・`pointerdown`・`scroll` のリスナーが無い。呼び出し側の API は props の整理を除き変わらない
- [ ] #2 候補の規約が現行と同じ: 部分一致・除外・上限8・新規作成の候補・先頭ハイライト・矢印の循環・Enter とクリックの確定・確定後に入力が空になる
- [ ] #3 IME 変換中のキーで、リストも入力も `onCancel` も上の層も動かない。判定は `isComposingKey`（keyCode 229 を含む）で、Combobox の中の window の capture で、自分の入力欄からの該当キーをすべて `stopPropagation` する（`preventDefault` はしない）。CDP 合成（`key=Process`・keyCode 229、`key=Escape`・keyCode 229・`isComposing=false`、`imeSetComposition` 中の Esc・Enter）で、ネイティブ dialog の中・ポップオーバーの中・インラインで各10回。ただしネイティブ dialog の中の `imeSetComposition` 中の Esc（`key=Escape`・`isComposing=true`）は対象外（`preventDefault` しないので dialog の `cancel` が発火する。§5。S4.3a で Ark の Dialog になってから確かめる）
- [ ] #4 Esc の段: リスト開 → リストだけ閉じる（Ark の層）、リスト閉 → `onCancel`（Combobox の中の window の capture）。ネイティブ dialog の中、ポップオーバーの中、右ペインのインラインで各10回、1回の Esc で1段。0・30・80・160ms 間隔の3回の連打でも段を飛ばさない（各形態10回）。タグのポップオーバーの `onEscapeKeyDown: preventDefault` が無い
- [ ] #5 外側クリック・入力欄の祖先のスクロール（`useCloseOnAnchorScroll`）・フォーカスが外へ出るときにリストが閉じ、リスト内の操作では閉じない（ポップオーバーの content の中へ出したリストを含む）。一致しない入力は外側クリックと Esc で消えない。リストを開いたまま backdrop を押すとリストだけ閉じ、ダイアログは残る。Esc 後のフォーカスは入力欄で、再オープンしない
- [ ] #6 作品編集ダイアログ > タグ追加 > 候補の Esc の段（529.4 の smoke）が新しい実装で通る
- [ ] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
追加の確認（報告に書く）: ユーザーが Windows 実機でダイアログ内のコンボボックスの IME（変換中の Esc・Enter）をキー記録アーティファクトで確かめる。統括はそのための手順と URL を渡す。
<!-- SECTION:NOTES:END -->
