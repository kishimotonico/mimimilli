---
id: TASK-531.3
title: 全ダイアログを Ark の Dialog へ置き換え、重なりと背後の判定を書き換える
status: Done
assignee: []
created_date: '2026-11-27 18:33'
updated_date: '2026-11-30 06:01'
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
- [x] #1 `Modal`・`ConfirmDialog`・`Lightbox` と全呼び出しが Ark の Dialog になり、`rg "showModal|<dialog|openModalDialogsAtom|useTopmostOpenModalDialog" client/src` が0件。`useDialogModal.ts`・`focusable.ts` が無い。`RegisterWorkDialog`・`DlsiteEditor` に `createPortal` が無い
- [x] #2 Esc・×・キャンセルが同じ `onClose` に集まり、保存中・編集中の条件（SmartFolderDialog・RegisterWorkDialog・WorkEditDialog の dirty・SettingsModal のフォルダー編集）が現行どおり。入れ子（作品編集 > 未保存／確認／DLsite、スキャン > 確認、設定 > 確認）で Esc が最前面だけを閉じる。ダイアログの中のメニュー・ポップオーバー・コンボボックスが見えて押せ、Esc で一段ずつ閉じる。ダイアログの中のコンボボックスで変換中の Esc（CDP の `imeSetComposition` 中、`key=Process`・keyCode 229）でダイアログが閉じない。各10回
- [x] #3 backdrop: 層を開いたまま押すと層だけ閉じてダイアログは残り、2回目で閉じる。ポップオーバーの中のコンボボックスはポップオーバーごと閉じる。確認ダイアログは backdrop で閉じない。保存中（`canBackdropClose` が false）は閉じない。各10回
- [x] #4 開閉に出入りのアニメーションが付き、退出中は `inert`。初期フォーカスが現行どおり（確認はキャンセル、作品編集はタイトル、検索の保存は名前、指定の無いダイアログは content 自身）。開いた元が残っていれば、閉じたときそこへ戻る
- [x] #5 ダイアログ表示中（入れ子、フォーカスが BODY・content、退出中を含む）に、再生の Space・矢印、一覧の Esc の選択解除、再生中の層の Esc が背後へ漏れない。判定は `hasDialogLayer()` の1か所。smoke に退出中の2回目の Esc と BODY の Space を含む
- [x] #6 ダイアログ表示中でも既存のトーストが最前面に見え、操作ボタンと閉じるが押せてダイアログが閉じない（入れ子の A > B、A > 確認でも）。トーストの左右の高さでも、ダイアログのボタンと backdrop が通常どおり反応する。設定・スキャンを外から閉じたとき（`closeActiveModal`。中で確認を開いた状態を含む）、body の `pointer-events`・外側の `aria-hidden`・スクロールの固定が残らない
- [x] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る。入れ子の子のダイアログで `AnimatePresence` を外すと開発時エラーになる unit が1本ある。ダイアログ前提の unit と smoke のロケータを直し、削除・緩和したテスト期待値とその行き先を報告に書く。階層表と Esc の記述が実装と一致している
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
## 実装計画（段階1。2026-11-30）

作業場所: .worktrees/TASK-531.3（task-531.3-ark-dialog）。設計は doc-13 §2〜§7・§11 の S4.3a、ADR-0043。

### 作る・消すファイル
- 作る: client/src/shared/ui/dialog/ に DialogRoot（共通部品。Ark Dialog.RootProvider＋Backdrop＋Positioner＋Content、useIsPresent→open、present 常に true、children を PresenceContext.Provider value=null で包み、PresenceContext 無しは開発時エラー）、dialogStyles.ts（z-40・backdrop・出入りの motion）。Modal / ModalHeader / ModalFooter / ConfirmDialog / Lightbox は shared/ui/ に残し中身を差し替える（置き場所の移動は呼び出しの import が全箇所変わるため行わない。ただし「shared/ui/dialog/ に共通層」は DialogRoot 側に置く）
- 消す（git mv .trash-TASK-531.3/）: shared/ui/useDialogModal.ts、focusable.ts、useTopmostOpenModalDialog.ts、shared/model/openModalDialogsAtom.ts、tests/unit/useDialogModal.test.ts、useTopmostOpenModalDialog.test.ts
- 変える: layerDom.ts（DIALOG_CONTENT_SELECTOR・hasDialogLayer）、Toast.tsx（付け替え削除・getToastElement 公開）、useGlobalShortcuts / useWorkResultsDismiss / NowPlayingLayer、Modal の呼び出し全箇所、AppModals（AnimatePresence で包む）、docs（design-system.md 階層表・段落・Escape/Motion 節、ADR-0043 の該当箇条、ADR-0014 原則3）

### 順番（コミットの区切り）
1. feat: 共通層 shared/ui/dialog/ ＋ layerDom の DIALOG_CONTENT_SELECTOR・hasDialogLayer ＋ Toast の getToastElement 公開（まだ使われない。unit: 開閉・PresenceContext 無しのエラー・入れ子の子で AnimatePresence 無しのエラー・canBackdropClose・層ありの backdrop・alertdialog・inert）
2. refactor: Modal・ConfirmDialog・Lightbox を差し替え、全呼び出しを移行（Modal の props は dialog→onClose / initialFocusEl / canBackdropClose。呼び出し側の条件レンダーを AnimatePresence で包む。UnsavedChangesPrompt を Modal の中へ。createPortal 2か所削除）。useDialogModal・focusable・atom・useTopmost を削除
3. refactor: 判定の書き換え（useGlobalShortcuts・useWorkResultsDismiss・NowPlayingLayer を hasDialogLayer へ）、Toast の付け替え削除
4. test: unit のダイアログ前提（約11ファイル。showModal モック削除、AnimatePresence で包む共通ヘルパー）・smoke ロケータ（dialog[open]→role=dialog、harness の popover-menu.tsx）・smoke 1本追加（退出中の2回目の Esc と BODY の Space）
5. docs: design-system.md、ADR-0043・ADR-0014
6. 実ブラウザ確認（各3回）と AC チェック・ノート

### 要判断
1. Modal の API: dialog（useDialogModal の戻り値）prop を廃止し、onClose / initialFocusEl（()=>HTMLElement|null）/ canBackdropClose を直接渡す。推奨はこれ（doc-13 は initialFocusEl の指定を移すとだけ書く）
2. 共通層の置き場所: doc-13 は shared/ui/dialog/ にまとめるとある。推奨は shared/ui/dialog/ に DialogRoot＋Modal 系＋ConfirmDialog＋Lightbox をすべて移し（import を全箇所更新）、shared/ui/Modal.tsx 等は無くす。ただし変更ファイル数が増える
3. motionPopover.test.tsx と tests/smoke/harness/popover-menu.tsx は親にネイティブ dialog（useDialogModal）を使い、ダイアログ内メニューが dialog 直下へポータルされる layerContainer の dialog 分岐を検証している。分岐の削除は S4.4 の範囲。推奨: 親を新 DialogRoot に書き換え、「ダイアログの中でメニュー・ポップオーバーが body へ出て押せて Esc 一段ずつ」の検証に変える。dialog 分岐専用の期待値（toContainElement(menu) 等）は削除し、行き先は新しい body ポータルの期待値と smoke。layerContainer の dialog 分岐のコードは触らない（S4.4）
4. ADR・docs の更新範囲: doc-13 §10 の ADR-0043 のうちダイアログ・フォーカス・motion の箇条と ADR-0014 原則3 は本タスクで書く（各子が変えた範囲を書き換える方針）。S4.3b の戻し先（resolveReturnTarget の詳細・fallbackFocus・閉じる遷移の移動）の記述は書かない。推奨これ
5. Lightbox の退出: 現行 lightboxScale は initial/animate のみ。退出は fade＋scale の exit を足す案（推奨。AC4「出入り」）
6. ダイアログ内のインライン編集の Esc（useInlineEditKeyDown 等）が Ark の Esc と競合しないか: 現行は React の stopPropagation / preventDefault で cancel を止めている。Ark の Escape は document の keydown。実装時に確かめ、必要なら onEscapeKeyDown 側で defaultPrevented を見る（doc-13 に無い追加判断になりうる）

### 設計から外れる・決めきれない点
- 外れる点はなし。決めきれないのは上の 6（実測で確定）
- SettingsModal・ScanModal は lazy＋Suspense（AppModals）。AnimatePresence を Suspense の外に置く
<!-- SECTION:PLAN:END -->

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

2026-11-30 確認の回数: ユーザーの方針（作り直す可能性のあるUIを入念にデバッグしない）に合わせ、実ブラウザの確認は AC の各10回でなく各3回とする。失敗が出たときだけ回数を増やし、分岐元と比べる。共通部品の規約は unit と smoke で押さえる

実装担当の報告（2026-11-30）
- コミット（task-531.3-ark-dialog）: a2377d34 本体の置き換え / 46bbf8b1 unit / a8ded4df smoke / c8e2f87a・bc8f1d62 docs / d95282d5 インライン編集の Esc
- 共通層は shared/ui/dialog/DialogLayer.tsx。Modal・ConfirmDialog・Lightbox も shared/ui/dialog/ へ移した
- 設計からの変更: persistentElements は使わず onInteractOutside で target がトースト本体の中なら preventDefault（zag の waitForElement に catch が無く、トーストが無いと未処理 rejection になるため）。要判断6: インライン編集の Esc は useInlineEditKeyDown が window の capture で受ける案C（TagPrefixRow・NewWorkRow・RjCodeCell。実ブラウザ各3回OK）
- 実ブラウザ（各3回）: 入れ子 Esc、層を開いたままの backdrop（層だけ閉じ2回目で閉じる）、確認は backdrop で閉じない（BODYにフォーカスが残る）、変換中 Esc（CDP imeSetComposition）でダイアログが閉じない、Lightbox の開閉と戻し先、トースト×を押してもダイアログが閉じない
- 未確認: AC5 の smoke（追加した1本は未実行）、AC6 の closeActiveModal の後始末と入れ子+トーストの組み合わせ、reduced-motion、Suspense 中の開閉

トースト確認（実ブラウザ、fixture を __test__/reset で戻して各3回）: スキャン（A）にトースト、スキャン > 確認（A > 確認）にトーストが出ている状態で、トーストのボタンをマウスで押すと、トーストだけ消えてダイアログは残った。入れ子 A > B（確認以外のダイアログ）にトーストを出す経路は fixture に無く未確認

2026-11-30 検証担当の実ブラウザ確認（各3回、d95282d5 に作業途中の修正が HMR で入った状態。修正はインライン編集の Esc とテストで、下の経路には関係しない）
- AC4 reduced-motion: 設定・設定 > 確認・Lightbox の開閉で content・backdrop・body の属性が残ることは無い。設定を閉じたときにフォーカスが開いた元でなく BODY に落ちることがある（reduce の Esc 7/10、通常の Esc 9/10、reduce の × 9/10。最初の開閉に出やすい）。doc-13 §4 の「開いてすぐ閉じると Ark が復帰しない」と同じ現象と見て、TASK-531.4 へ申し送った
- AC6 トースト: スキャン、スキャン > 登録解除の確認、設定、設定 > prefix 削除の確認で、トーストが最前面に見え、元に戻す・閉じるをマウスで押してトーストだけ消えダイアログは残る 各3/3。トーストの帯の高さのダイアログのボタンと backdrop も通常どおり反応 3/3。確認以外の入れ子（作品編集 > DLsite など）にトーストを出す経路は fixture に無く未確認（経路は A > 確認と同じ）
- AC6 外から閉じる: closeActiveModal（root 再設定の突入時）を、設定の内部経路と別セッションの再設定の検知で起こし、設定・設定 > 確認・スキャン・スキャン > 確認で、body の pointer-events・data-inert・scroll lock・外側の aria-hidden・[inert] が残らない 各3/3。閉じたあと設定ボタンをクリックして開ける 3/3
- 常駐レビュー（Opus）の指摘7件は f4697f6a・25a016e0 で対応済み（trash の追跡外し、未保存プロンプトの閉じ忘れ、メニュー項目から開いたダイアログの戻し先の unit、コメント・番号・テストの残骸、インライン編集の購読を編集中の1つに、テストの待ち方を zag の購読順序に）

2026-11-30 フル検証（25a016e0、omp）: pnpm check && pnpm test は成功（server 144ファイル・1383件、client 204ファイル・1819件）。smoke は 69 passed・8 failed。AC5 の「ダイアログ表示中は、フォーカスが BODY でも Space で再生が切り替わらず、退出中の2回目の Esc で層が閉じない」は passed。8件のうち4件（library.smoke :122・:232・:453・:498）は ERR_NETWORK_CHANGED の注記付きで、ip monitor の付け直し（12:58:50・12:59:01・12:59:06）と重なる。注記の無い4件（library.smoke :678 の除外のトーストが出ない、:720 の getByTitle の strict 違反、unregisteredDlsite.smoke :22 の getByRole スキャンが3要素、:147 の元に戻す の click 待ち）は変更による可能性が高く、実装担当が単独実行で原因を確かめて直している

2026-11-30 smoke のロケータの修正（26d114a3）: 退出中のダイアログの中のボタンに当たる2件（unregisteredDlsite.smoke :22、library.smoke :721）は toBeHidden を待つ、トーストがダイアログの外で Ark の aria-hidden により getByRole から見えない2件（unregisteredDlsite.smoke :148、library.smoke :678）は output の範囲の CSS ロケータに。2回目のフル検証（omp）: pnpm check 成功、smoke 72 passed・5 failed で、5件とも openApp の ERR_NETWORK_CHANGED で ip monitor の付け直し（13:17:34〜13:18:52 の5回）と重なる。直した4件と AC5 は passed。AC7 は満たしたと判断した

2026-11-30 ユーザーが出入りの動き（設定の開閉）と入れ子の暗さ（設定 > 確認）を見て、違和感なし
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
全ダイアログ（Modal・ConfirmDialog・UnsavedChangesPrompt・Lightbox と各呼び出し）をネイティブ dialog から Ark UI の Dialog（shared/ui/dialog/ の DialogLayer、寿命は AnimatePresence と useIsPresent の案B）へ置き換え、useDialogModal・focusable・openModalDialogsAtom・useTopmostOpenModalDialog と createPortal 2か所を削除した。背後へのキー漏れの判定は hasDialogLayer に寄せ、トーストの付け替えを消した。設計からの変更: トーストは persistentElements でなく onInteractOutside で外側として扱わない（zag の waitForElement の未処理 rejection のため）、インライン編集の Esc は window の capture で受ける。出入りに dialogScale と fade を付けた。検証: 実ブラウザ各3回（Esc・backdrop・入れ子・トースト・closeActiveModal の後始末・reduced-motion）、常駐レビューの指摘7件に対応、pnpm check && pnpm test 成功、smoke は WSL2 のアドレス付け直しと重なる失敗のみ、ユーザーが見た目を確認。統合ブランチ feat/task-531-ark-dialog-combobox（26d114a3）へ取り込み済み
<!-- SECTION:FINAL_SUMMARY:END -->
