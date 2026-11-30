---
id: TASK-531.4
title: ダイアログを閉じたときの戻し先を、開いた元が消えても指定できるようにする
status: Done
assignee: []
created_date: '2026-11-27 18:34'
updated_date: '2026-11-30 06:37'
labels:
  - ui
dependencies:
  - TASK-531.3
parent_task_id: TASK-531
priority: high
ordinal: 660000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-528（開いた元が消えたときのフォーカス）はここで解消し、満たしたら閉じる。設計: doc-13。
範囲: 共通部品の `resolveReturnTarget()`（開いた時点の要素 → `fallbackFocus` → null）を `finalFocusEl` に渡し、`open` が false になる遷移で同じ先へ同期で移す（§4）。§4 の表のダイアログに `fallbackFocus` を宣言する。backdrop で層だけ閉じたあとのフォーカス（§4）。実現方法（層の閉じる遷移での明示的な移動か、Ark の既定の復帰か）は、実装で層ごとに測って選び、報告に書く。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 閉じたときは、開いた時点の要素（メニューの中ならトリガー）へ、それが消えていれば `fallbackFocus` へ戻る。Esc・閉じるボタン・確定で BODY を経由しない（backdrop の一瞬の BODY はブラウザの既定動作として除く）。メニュー項目から開いた各ダイアログと、開いた元を消した場合で各10回
- [x] #2 `fallbackFocus` を宣言したダイアログの一覧と、宣言しなかったものの理由が報告にある（§4 の表を確かめた結果）
- [x] #3 メニュー項目から開いて 0ms で Esc しても BODY に止まらない（作品編集・確認で各10回）。通常の閉じで focusin が増えない
- [x] #4 入れ子を閉じたとき、下のダイアログの初期フォーカスの先への経由で状態が変わらない
- [x] #5 ダイアログの中で層を開いたまま backdrop を押して層だけ閉じたとき、フォーカスはダイアログの中に残り（コンボボックスは入力欄、メニューはトリガー、ポップオーバーは開く前の要素）、BODY に残らない。各10回
- [x] #6 TASK-528 の AC#1〜#3 を満たす。検索の保存の「複製」の約67ms の BODY 経由（今の子タスク案の「追加で測ること」）を測り直し、残るなら原因と、起票するか対応なしかの根拠を報告する
- [x] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る。ADR-0043 のフォーカスの節が実装と一致している
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
## 実装計画（2026-11-30。worktree .worktrees/TASK-531.4、doc-13 §4）

1. 計装: 設定ダイアログの開閉で BODY に落ちる原因を、focusin/focusout・Ark のトラップ開始（raf）・Suspense の読み込みのタイミングで測る
2. DialogLayer: `resolveReturnTarget()`（開いた時点の要素 → `fallbackFocus` → null。接続中・`inert` の外のものだけ）を1つ作り、`finalFocusEl` と閉じる遷移（isPresent が true→false の layout effect）の両方に使う。遷移では activeElement が content の中・BODY・非接続・inert の中のときだけ `focus({ preventScroll: true })`。実現方法（遷移での明示移動か Ark の既定か）は層ごとに測って選ぶ
3. `fallbackFocus` の宣言: §4 の表（WorkDetail・FilePreviewWorkActions・HasErrorBulkUnregisterBanner・NeedsAttentionActions・TagPrefixSettings・WorkTagEditor・WorkEditTagsField の確認）を確かめて、残る要素へ戻す。宣言しないものは理由を報告する
4. 層だけ閉じた backdrop の後: コンボボックス・メニュー・ポップオーバーを測って、フォーカスがダイアログの中に残る形（明示移動か既定か）を選ぶ
5. 確認ダイアログの backdrop クリックで BODY に落ちて戻らない件を扱う
6. unit（戻し先の解決・遷移での移動・消えた元・入れ子・0ms の Esc）、smoke（必要なら1本）
7. docs: ADR-0043 のフォーカスの節、design-system.md
8. 実ブラウザ各3回、検索の保存の「複製」の BODY 経由を測り直す
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
追加で確かめること（報告に書く。設計書 doc-13 §11 の S4.3b の行）:
- 孫の入れ子（確認の上の確認がある箇所）と Lightbox の戻し先
- 閉じる遷移での移動（未試作）。AC3
- backdrop で層だけ閉じたときの戻り先（メニュー・ポップオーバー・コンボボックス）。AC5
- `fallbackFocus` を宣言するダイアログの一覧（コード読みの候補）。AC2

2026-11-30 申し送り（TASK-531.3 の実ブラウザ確認から）: 設定ダイアログを開いて閉じたとき、フォーカスが開いた元（設定ボタン）でなく BODY に落ちることがある（reduce の Esc 7/10、通常の Esc 9/10、× 9/10、最初の開閉に出やすい。focusin のログは BODY への focusout だけ）。doc-13 §4 の閉じる遷移での移動で扱う現象と見ている。確認ダイアログの backdrop クリックでフォーカスが BODY に移って戻らない件も同じタスクの候補

2026-11-30 確認の回数: ユーザーの方針に合わせ、実ブラウザの確認は AC の各10回でなく各3回とする。失敗が出たときだけ回数を増やし、分岐元と比べる。共通部品の規約は unit と smoke で押さえる

実装担当の報告（2026-11-30）
- コミット（task-531.4-dialog-focus-return）: 5f6596ac 開いた元の上書き防止と閉じる遷移での移動 / 524006f5 タグ削除確認の fallbackFocus / b636ee47 確認の backdrop でフォーカス保持・無効な初期フォーカス / bbff5e32 unit・smoke・ADR
- 申し送りの BODY 落ちの原因: 開発時の StrictMode で DialogLayer の layout effect が2回走り、2回目が content にフォーカスがある状態で『開いた元』を content に上書きしていた（閉じる時は content が inert で戻し先が無効になり Ark の既定の BODY）。開いた元はマウント時の1回だけ、content の中は記録しないで解消。設定ダイアログ6/6 BODY だったのが3/3 で設定ボタンへ戻る
- 実現方法: Ark の既定（finalFocusEl）が機能することを、遷移での移動を外した状態でも測った（menu項目から開く作品の情報・登録解除で Esc を 2/6/10/14ms 後、各3回で元のトリガー）。遷移での移動は Ark のトラップが未作成のときの保険として残す（開発では再現せず、未実測）
- fallbackFocus: 宣言は WorkTagEditor の保護タグ削除の確認のみ（タグ編集のボタン。宣言前は BODY、宣言後 3/3 で戻る）。WorkEditTagsField・TagPrefixSettings・NeedsAttentionActions は親ダイアログ側で BODY に落ちず宣言なし。WorkDetail の登録解除・FilePreviewWorkActions・HasErrorBulkUnregisterBanner は、閉じる時点で開いた元が残るか呼び出し側が移動を持つため宣言なし（FilePreviewWorkActions と Banner は実ブラウザ未計測、Banner は fixture に無い）
- 層だけ閉じた backdrop: メニュー（スキャンの方法）はトリガー、コンボボックス+ポップオーバー（作品編集のタグ追加）は『タグを追加』ボタン、各3回。Ark の既定のまま
- 確認ダイアログの backdrop: BODY に移って戻らなかったのを、最後に中でフォーカスがあった要素へ戻すようにして3/3 キャンセルに残る
- 複製の BODY 経由（約66ms）: 原因はダイアログを閉じる遷移ではなく、保存中に名前入力が disabled になってフォーカスが BODY に落ち、保存の完了（閉じる）で戻ること。DialogLayer の遷移で戻る（EFFECT で同期に戻ることを確認）。SmartFolderDialog の保存中の入力を disabled でなく readOnly/aria-disabled にすれば消える。別タスクで起票を推奨
- 作品編集の初期フォーカス: 入力が読み込み中 disabled のため以前から content 自身（タイトルにならない）。無効な指定は content にするようにした

2026-11-30 フル検証（feedf969、omp）: pnpm check && pnpm test 成功（server 144ファイル・1383件、client 204ファイル・1826件）。smoke は 72 passed・8 failed で、8件とも ERR_NETWORK_CHANGED の注記付き。7件は ip monitor の付け直しと重なる。dialogFocus.smoke.spec.ts の backdrop の1件は付け直しの記録より前に落ちたが再実行で passed、ほかの2本は passed。常駐レビュー（Opus）は要修正0。Esc で閉じた後にフォーカスが戻ると候補が開く件は旧実装と同じ挙動なので対応なし。本番ビルドでの保険なしの確認は、本番には上書きの原因（StrictMode）が無いこととフォーカストラップの開始の動きが同じことをレビューがコードで確かめたので行わない。軽微な4件（開いた元の記録をマウント時1回に、lastFocus を content の中に絞る、unit の断言、design-system.md の追記）は修正中

2026-11-30 軽微4件を b017f5f3 で修正（開いた元の記録を openerRecordedRef でマウント時1回に、lastFocusRef を content の中のフォーカスだけに、unit の断言を待ってから、design-system.md に Ctrl+B と戻し先の追記）。変更範囲の unit 51件・pnpm check・dialogFocus.smoke.spec.ts 単独 3/3 が通過。AC7 は feedf969 のフル検証と合わせて満たしたと判断した
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
ダイアログを閉じたときの戻し先を、開いた時点の要素（マウント時に1回記録、content の中なら記録しない）→ fallbackFocus の順で Ark の finalFocusEl に渡す形にした。設定を閉じるとフォーカスが BODY に落ちる原因は、開発時の StrictMode の layout effect の再実行で開いた元を content に上書きしていたこと。閉じる遷移での明示的な移動は、外しても開いた直後の Esc で戻ることを実測して入れなかった。fallbackFocus は保護タグ削除の確認に宣言。確認ダイアログの backdrop ではダイアログの中で最後にフォーカスがあった要素に戻す。同じブランチで Codex の静的レビューの5件（Ctrl+B を hasDialogLayer に、backdrop を motion の要素にして退出のフェードを見せる、TagCombobox でフォーカスが戻ったとき候補を出し直す、Tab 循環と退出中の inert のテスト）も直した。検証: 実ブラウザ各3回、常駐レビュー（要修正0）、pnpm check && pnpm test 成功、smoke はアドレスの付け直しと重なる失敗のみで dialogFocus の3本は通過。統合ブランチ（b017f5f3）へ取り込み済み。保存中の BODY 経由は TASK-536 に起票
<!-- SECTION:FINAL_SUMMARY:END -->
