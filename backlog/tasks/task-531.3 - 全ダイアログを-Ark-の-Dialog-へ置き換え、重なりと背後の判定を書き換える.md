---
id: TASK-531.3
title: 全ダイアログを Ark の Dialog へ置き換え、重なりと背後の判定を書き換える
status: To Do
assignee: []
created_date: '2026-11-27 18:33'
labels:
  - ui
dependencies:
  - TASK-531.2
parent_task_id: TASK-531
priority: high
ordinal: 659000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ネイティブ dialog の top layer が、inert を避けるポータル・Tab 循環の補完・cancel の伝播止め・backdrop 判定を要求している。Ark の層に寄せて Esc とフォーカスを1系統にする。ダイアログには退出アニメーションを付ける。設計: doc-13。
範囲:
- 共通層 `shared/ui/dialog/`: §3 の部品の形。寿命は案B（呼び出し側が条件レンダーを `AnimatePresence` で包み、共通部品が `useIsPresent()` を Root の `open` に、`present` を常に true で渡し、children を `PresenceContext.Provider value={null}` で包み、`PresenceContext` が無いとき開発時にエラー）。z 40、退出中は `inert`、`persistentElements` にトースト本体、`onInteractOutside` で `canBackdropClose` と開いている層の判定、`onEscapeKeyDown` で `isComposingKey`、`initialFocusEl`（指定が無ければ content 自身）、`finalFocusEl` は開いた時点の要素（`fallbackFocus` と閉じる遷移での移動は S4.3b）、確認は `alertdialog`
- 呼び出し: `Modal`・`ModalHeader`・`ModalFooter`、`ConfirmDialog`、`UnsavedChangesPrompt`、`Lightbox`、設定・スキャン・検索の保存・編集・作品編集・DLsite 適用・作品の情報・作品として登録。`createPortal` 2か所の削除。入れ子のダイアログは親の共通部品の children の中に描く（§3）ので、`WorkEditDialog` で `</Modal>` の後ろの兄弟に描いている `UnsavedChangesPrompt` を `Modal` の中へ移す（Ark は body へポータルするので表示の位置は変わらない）
- 判定: `layerDom.ts` に `DIALOG_CONTENT_SELECTOR` と `hasDialogLayer()`。`useGlobalShortcuts`・`useWorkResultsDismiss`・`NowPlayingLayer` をそれに寄せる（§7）
- トースト: `useTopmostOpenModalDialog` の付け替えを消し、常に body へ出す（`popover="manual"` は S4.5 まで残す）。`Toast.tsx` が表示中の本体を返す関数を公開する
- docs: design-system.md の階層表と段落（§2）、Escape・Motion 節
対象外: トーストの置き換え、`layerContainer` の dialog 分岐・`MotionPopover` の判定・native dialog ハーネスの削除（S4.4）、セレクト、フォーカスの戻し先の `fallbackFocus`（S4.3b）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `Modal`・`ConfirmDialog`・`Lightbox` と全呼び出しが Ark の Dialog になり、`rg "showModal|<dialog|openModalDialogsAtom|useTopmostOpenModalDialog" client/src` が0件。`useDialogModal.ts`・`focusable.ts` が無い。`RegisterWorkDialog`・`DlsiteEditor` に `createPortal` が無い
- [ ] #2 Esc・×・キャンセルが同じ `onClose` に集まり、保存中・編集中の条件（SmartFolderDialog・RegisterWorkDialog・WorkEditDialog の dirty・SettingsModal のフォルダー編集）が現行どおり。入れ子（作品編集 > 未保存／確認／DLsite、スキャン > 確認、設定 > 確認）で Esc が最前面だけを閉じる。ダイアログの中のメニュー・ポップオーバー・コンボボックスが見えて押せ、Esc で一段ずつ閉じる。ダイアログの中のコンボボックスで変換中の Esc（CDP の `imeSetComposition` 中、`key=Process`・keyCode 229）でダイアログが閉じない。各10回
- [ ] #3 backdrop: 層を開いたまま押すと層だけ閉じてダイアログは残り、2回目で閉じる。ポップオーバーの中のコンボボックスはポップオーバーごと閉じる。確認ダイアログは backdrop で閉じない。保存中（`canBackdropClose` が false）は閉じない。各10回
- [ ] #4 開閉に出入りのアニメーションが付き、退出中は `inert`。初期フォーカスが現行どおり（確認はキャンセル、作品編集はタイトル、検索の保存は名前、指定の無いダイアログは content 自身）。開いた元が残っていれば、閉じたときそこへ戻る
- [ ] #5 ダイアログ表示中（入れ子、フォーカスが BODY・content、退出中を含む）に、再生の Space・矢印、一覧の Esc の選択解除、再生中の層の Esc が背後へ漏れない。判定は `hasDialogLayer()` の1か所。smoke に退出中の2回目の Esc と BODY の Space を含む
- [ ] #6 ダイアログ表示中でも既存のトーストが最前面に見え、操作ボタンと閉じるが押せてダイアログが閉じない（入れ子の A > B、A > 確認でも）。トーストの左右の高さでも、ダイアログのボタンと backdrop が通常どおり反応する。設定・スキャンを外から閉じたとき（`closeActiveModal`。中で確認を開いた状態を含む）、body の `pointer-events`・外側の `aria-hidden`・スクロールの固定が残らない
- [ ] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る。入れ子の子のダイアログで `AnimatePresence` を外すと開発時エラーになる unit が1本ある。ダイアログ前提の unit と smoke のロケータを直し、削除・緩和したテスト期待値とその行き先を報告に書く。階層表と Esc の記述が実装と一致している
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
追加で確かめること（報告に書く。設計書 doc-13 §11 の S4.3a の行）:
- Ark の Dialog の中のコンボボックスで変換中の Esc（ネイティブ dialog の間は対象外）。AC2
- 決定の z の値（40／50／60）そのもの（計測は 60／65／top layer）。AC2・AC6
- トースト本体を `persistentElements` に渡す構成（計測は host）。AC6
- 開いている層の判定を `:not([inert])` で引く形（計測は `[data-state=open]`）。AC3
- 寿命（案B）の遅延読み込み（`Suspense`）での開閉と退出、Esc 以外の閉じ方での戻し先、reduced-motion での退出、実クリックでの開き直し
- 外から閉じる経路（`closeActiveModal`）の後始末。AC6
- ダイアログの出入りの最中に層を開いたときの配置
- 入れ子の暗さが今のネイティブ dialog と同じか、出入りの見た目（確認でユーザーに見せる）
<!-- SECTION:NOTES:END -->
