---
id: TASK-531.2
title: TagCombobox を Ark の Combobox で作り直し、IME と Esc の規約を保つ
status: Done
assignee: []
created_date: '2026-11-27 18:33'
updated_date: '2026-11-30 01:48'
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
- [x] #3 IME 変換中のキーで、リストも入力も `onCancel` も上の層も動かない。判定は `isComposingKey`（keyCode 229 を含む）で、Combobox の中の window の capture で、自分の入力欄からの該当キーをすべて `stopPropagation` する（`preventDefault` はしない）。CDP 合成（`key=Process`・keyCode 229、`key=Escape`・keyCode 229・`isComposing=false`、`imeSetComposition` 中の Esc・Enter）で、ネイティブ dialog の中・ポップオーバーの中・インラインで各10回。ただしネイティブ dialog の中の `imeSetComposition` 中の Esc（`key=Escape`・`isComposing=true`）は対象外（`preventDefault` しないので dialog の `cancel` が発火する。§5。S4.3a で Ark の Dialog になってから確かめる）
- [x] #4 Esc の段: リスト開 → リストだけ閉じる（Ark の層）、リスト閉 → `onCancel`（Combobox の中の window の capture）。ネイティブ dialog の中、ポップオーバーの中、右ペインのインラインで各10回、1回の Esc で1段。0・30・80・160ms 間隔の3回の連打でも段を飛ばさない（各形態10回）。タグのポップオーバーの `onEscapeKeyDown: preventDefault` が無い
- [x] #5 外側クリック・入力欄の祖先のスクロール（`useCloseOnAnchorScroll`）・フォーカスが外へ出るときにリストが閉じ、リスト内の操作では閉じない（ポップオーバーの content の中へ出したリストを含む）。一致しない入力は外側クリックと Esc で消えない。リストを開いたまま backdrop を押すとリストだけ閉じ、ダイアログは残る。Esc 後のフォーカスは入力欄で、再オープンしない
- [x] #6 作品編集ダイアログ > タグ追加 > 候補の Esc の段（529.4 の smoke）が新しい実装で通る
- [x] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
追加の確認（報告に書く）: ユーザーが Windows 実機でダイアログ内のコンボボックスの IME（変換中の Esc・Enter）をキー記録アーティファクトで確かめる。統括はそのための手順と URL を渡す。

2026-11-28 進行状況（環境の再起動で中断）: 実装はブランチ task-531.2-tag-combobox の db495e9f まで（worktree .worktrees/TASK-531.2、未コミットなし）。AC1・AC2 は実装担当が確認済み。Opus の常駐レビューは修正後に「コミット可」（指摘は全件反映済み: インラインの候補クリックが確定しない回帰を layerContainer の LAYER_HOST_SELECTOR で修正、value: [] の制御、リスト閉の IME テスト、外側クリックのテストの分離、WorkEditDialog.test を userEvent に）。テスト: 93944fc8 で pnpm check 成功、unit は WorkEditDialog.test の1件が毎回落ちたが 89d99a7c で修正し client の unit 全体（204ファイル・1826件）が通過。smoke は 93944fc8 で負荷（load 108）の中 9件失敗、失敗分の再実行で全通過、AC6 の smoke は単独2回とも通過（db495e9f では未実行）。実ブラウザ検証は 7b32f972 で途中まで実施したが結果のファイルが再起動で消えた。残りの確認（db495e9f で）: (1) AC3〜AC5 を3形態（ネイティブ dialog＝作品編集のタグ追加・作品として登録、ポップオーバー＝タグ追加ポップオーバー、右ペインの狭幅インライン）で各10回。IME は CDP 合成3種、Esc は 0・30・80・160ms の3回連打を含む (2) インラインで候補をクリックして確定する（10回）(3) 右ペインの下端近くで候補8件のとき、リストが切れず全件押せるか・flip・再生バーに隠れないか（5回、スクリーンショット）(4) 作品として登録でタグを追加→削除→同じタグを再入力して候補が aria-selected・data-state=checked にならない（3回）(5) pnpm check && pnpm test と pnpm test:smoke を負荷の低いときに1回 (6) ユーザーの Windows 実機での IME 確認。手順の測り方は doc-13 §1 のコンボボックスの節

2026-11-30 実ブラウザ検証（db495e9f、.worktrees/TASK-531.2-verify、Playwright の CDP 合成）。形態は (a1) 作品編集ダイアログのタグ追加ポップオーバー、(a2) 作品として登録のインライン、(b) ページ上のタグ追加ポップオーバー、(c) 右ペイン狭幅のインライン。
- AC3: Process・229／Escape・229・isComposing=false／Enter・229 はリストの開閉ともに全形態 10/10。imeSetComposition 中の Esc・Enter は (b)(c) で 10/10、(a) の Esc は対象外（dialog の cancel が 10/10 発火、仕様どおり）。リスト閉から imeSetComposition すると変換中の入力でリストが再オープンするので、imeSetComposition の2種は実質リスト開の試験
- AC4: 単発と 0・30・80・160ms の3回連打が全形態 10/10。TagAddPopover・WorkTagEditor・WorkEditTagsField に onEscapeKeyDown・preventDefault は無い
- AC5: 外側クリック・祖先スクロール・Tab でのフォーカス移動で閉じる、リスト内の操作で閉じない、一致しない入力が Esc で消えない、backdrop で層だけ閉じる（(a1) はポップオーバーとリスト、(a2) はリスト）、Esc 後のフォーカスと再オープンなし、が全形態 10/10。(c) だけ一致しない入力が外側クリックで入力欄ごと消える（0/10、TagAddPopover の useDismissOnOutsideInteraction）
- インラインの候補クリックでの確定 10/10。作品として登録で追加→削除→再入力しても aria-selected=false・data-state=unchecked 3/3
- 下端近くの候補8件＋新規作成: 高さ 460〜600 は上へ flip、700 は下に出てバーより前面で OK。420（入力欄がバーの裏に半分隠れる）はリストが開いた約20ms後にプレビュー本体の scrollTop が 0→32 に動いて useCloseOnAnchorScroll で閉じる（5/5、500ms 間隔の入力でも再現）。380 は flip してもリスト上端が y=-34 で先頭行が押せない
- 要判断の (c) の外側クリック、420、380、(b) のリストの角のクリックでポップオーバーごと閉じる件は、変更前（324f2b0d、.worktrees/TASK-531.2-base）との比較を検証中

2026-11-30 変更前（324f2b0d）との比較と判断。4件とも変更前から同じ挙動で、今回の回帰ではない。
- (c) の一致しない入力が外側クリックで消える: 旧でも 0/10 で同じ。外側の操作で入力欄そのものを閉じるのはインラインの入れ物（TagAddPopover の useDismissOnOutsideInteraction）の仕様で、AC5 の「消えない」はリストが閉じるときに入力を消さないこと（(a)(b) で 10/10）を指す。対応なし
- 420px で1文字目のあとにリストが閉じる: 旧でも 5/5（プレビュー本体の scrollTop が旧 0→8、新 0→32）。プレビュー本体への scroll API の呼び出しは無く、キャレット位置の調整と見られる。コンボボックスの範囲外なので TASK-535 に起票
- 380px で先頭行が押せない: 旧は下に出て押せる行が0行、新は上へ flip して7行が押せる。高さ380の窓で再生バーを出したまれな条件で、新しい実装のほうが良い。対応なし
- (b) のリストの角のクリックで閉じる件: 角（x+1,y+1）でも内側へ 2・4px でも新旧とも 10/10 で閉じず、再現しない。最初の失敗はリスト上のホイールでページ本体がスクロールしたため。これは新旧とも同じで、祖先のスクロールで閉じる規約どおり。対応なし
- 残り: AC6・AC7（smoke と check・test）、ユーザーの Windows 実機の IME 確認

2026-11-30 フル検証（db495e9f、omp が実行）: pnpm check && pnpm test は成功（server 144ファイル・1383件、client 204ファイル・1826件、失敗0）。pnpm test:smoke は 72 passed・4 failed。AC6 の「作品編集: タグ追加の Esc は候補、ポップオーバー、ダイアログの順に一段ずつ閉じる」は passed。落ちた4件（rootReconfiguration「失敗（予約パス）→…」、saveSearch のチップ上書き・層を開く→閉じる→戻る・サイドバーを閉じたまま）はどれも openApp で .mll-sidebar が出ず、ERR_NETWORK_CHANGED の注記付き。失敗分の再実行でも4件とも落ち、直後に 324f2b0d で流すと4件とも通った。新旧を交互に流して切り分け中

2026-11-30 ユーザーが Windows 実機の Chrome で、作品編集ダイアログと作品として登録のタグ入力の IME（変換中の Esc・Enter）を確かめ、違和感のある動きは無かった。この周辺のUIは近く作り直す予定なので、画面ごとの確認はこれ以上深追いしない

2026-11-30 AC7 の判断: check と unit は成功。フルの smoke は3回とも数件落ちたが、落ちたテストは毎回別（4件・5件・3件で重なりなし）で、すべて ERR_NETWORK_CHANGED の注記付き。3回目は ip -ts monitor address を同時に記録し、失敗の待ちの区間に eth0 の付け直し（10:42:18、10:44:23・28）が重なることを確かめた（HANDOFF.md の WSL2 のアドレス付け直し）。付け直しが無い時間帯の交互の再実行では、新旧とも落ちた4件が通った。AC6 の smoke は3回中2回 passed、残る1回は warmUp の期限切れで Esc の断言の前。コンボボックスによる失敗は無いと判断した
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
TagCombobox を Ark UI の Combobox で作り直し、自前の Esc・pointerdown・scroll のリスナーを無くした。IME 変換中のキーは Combobox の中の window の capture で止め、Esc はリスト（Ark の層）→ onCancel の1段ずつ。リストの出し先は layerContainer に従い、インラインのパネルも層の出し先にした。タグのポップオーバーの onEscapeKeyDown: preventDefault を削除。検証: 実ブラウザで3形態の IME 合成・Esc の段と連打・外側クリックとスクロール、ユーザーの Windows 実機 IME、pnpm check && pnpm test 成功、smoke は WSL2 のアドレス付け直しと重なった失敗のみで AC6 は通過。統合ブランチ feat/task-531-ark-dialog-combobox（a7276ab2）へ取り込み済み
<!-- SECTION:FINAL_SUMMARY:END -->
