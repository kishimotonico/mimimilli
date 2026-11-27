---
id: TASK-531.2
title: TagCombobox を Ark の Combobox で作り直し、IME と Esc の規約を保つ
status: In Progress
assignee: []
created_date: '2026-11-27 18:33'
updated_date: '2026-11-27 19:47'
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
- [x] #1 `TagCombobox` が Ark の Combobox になり、自前の Esc・`pointerdown`・`scroll` のリスナーが無い。呼び出し側の API は props の整理を除き変わらない
- [x] #2 候補の規約が現行と同じ: 部分一致・除外・上限8・新規作成の候補・先頭ハイライト・矢印の循環・Enter とクリックの確定・確定後に入力が空になる
- [ ] #3 IME 変換中のキーで、リストも入力も `onCancel` も上の層も動かない。判定は `isComposingKey`（keyCode 229 を含む）で、Combobox の中の window の capture で、自分の入力欄からの該当キーをすべて `stopPropagation` する（`preventDefault` はしない）。CDP 合成（`key=Process`・keyCode 229、`key=Escape`・keyCode 229・`isComposing=false`、`imeSetComposition` 中の Esc・Enter）で、ネイティブ dialog の中・ポップオーバーの中・インラインで各10回。ただしネイティブ dialog の中の `imeSetComposition` 中の Esc（`key=Escape`・`isComposing=true`）は対象外（`preventDefault` しないので dialog の `cancel` が発火する。§5。S4.3a で Ark の Dialog になってから確かめる）
- [ ] #4 Esc の段: リスト開 → リストだけ閉じる（Ark の層）、リスト閉 → `onCancel`（Combobox の中の window の capture）。ネイティブ dialog の中、ポップオーバーの中、右ペインのインラインで各10回、1回の Esc で1段。0・30・80・160ms 間隔の3回の連打でも段を飛ばさない（各形態10回）。タグのポップオーバーの `onEscapeKeyDown: preventDefault` が無い
- [ ] #5 外側クリック・入力欄の祖先のスクロール（`useCloseOnAnchorScroll`）・フォーカスが外へ出るときにリストが閉じ、リスト内の操作では閉じない（ポップオーバーの content の中へ出したリストを含む）。一致しない入力は外側クリックと Esc で消えない。リストを開いたまま backdrop を押すとリストだけ閉じ、ダイアログは残る。Esc 後のフォーカスは入力欄で、再オープンしない
- [ ] #6 作品編集ダイアログ > タグ追加 > 候補の Esc の段（529.4 の smoke）が新しい実装で通る
- [ ] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
追加の確認（報告に書く）: ユーザーが Windows 実機でダイアログ内のコンボボックスの IME（変換中の Esc・Enter）をキー記録アーティファクトで確かめる。統括はそのための手順と URL を渡す。

2026-11-28 進行状況（環境の再起動で中断）: 実装はブランチ task-531.2-tag-combobox の db495e9f まで（worktree .worktrees/TASK-531.2、未コミットなし）。AC1・AC2 は実装担当が確認済み。Opus の常駐レビューは修正後に「コミット可」（指摘は全件反映済み: インラインの候補クリックが確定しない回帰を layerContainer の LAYER_HOST_SELECTOR で修正、value: [] の制御、リスト閉の IME テスト、外側クリックのテストの分離、WorkEditDialog.test を userEvent に）。テスト: 93944fc8 で pnpm check 成功、unit は WorkEditDialog.test の1件が毎回落ちたが 89d99a7c で修正し client の unit 全体（204ファイル・1826件）が通過。smoke は 93944fc8 で負荷（load 108）の中 9件失敗、失敗分の再実行で全通過、AC6 の smoke は単独2回とも通過（db495e9f では未実行）。実ブラウザ検証は 7b32f972 で途中まで実施したが結果のファイルが再起動で消えた。残りの確認（db495e9f で）: (1) AC3〜AC5 を3形態（ネイティブ dialog＝作品編集のタグ追加・作品として登録、ポップオーバー＝タグ追加ポップオーバー、右ペインの狭幅インライン）で各10回。IME は CDP 合成3種、Esc は 0・30・80・160ms の3回連打を含む (2) インラインで候補をクリックして確定する（10回）(3) 右ペインの下端近くで候補8件のとき、リストが切れず全件押せるか・flip・再生バーに隠れないか（5回、スクリーンショット）(4) 作品として登録でタグを追加→削除→同じタグを再入力して候補が aria-selected・data-state=checked にならない（3回）(5) pnpm check && pnpm test と pnpm test:smoke を負荷の低いときに1回 (6) ユーザーの Windows 実機での IME 確認。手順の測り方は doc-13 §1 のコンボボックスの節
<!-- SECTION:NOTES:END -->
