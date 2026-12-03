---
id: TASK-540
title: DlsiteEditor の unit が全体実行で時々落ちる原因を切り分けて直す
status: Done
assignee: []
created_date: '2026-12-03 04:02'
updated_date: '2026-12-03 10:26'
labels:
  - test
  - client
dependencies: []
priority: medium
ordinal: 667000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
client/tests/unit/DlsiteEditor.test.tsx の失敗系のテスト（「失敗: 適用が例外を投げても…」、dlsite_refetch_required・source_changed の失敗テスト）が、pnpm test の全体実行で時々落ちる（2026-12-03、TASK-539 の作業中に観測）。担当の計測では、「失敗: 適用が例外を投げても…」は master で8回中2回、TASK-539 のブランチで8回中4回落ち、ファイル単体の実行では8回とも通った。master でも落ちるので TASK-539 の変更が原因ではないと判断したが、原因（負荷時のタイミング依存、テスト間の状態の持ち越し等）は未確定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 落ちる原因を、根拠付きで特定している
- [x] #2 原因に応じてテストか実装を直している（待ち時間を延ばすだけ・リトライ・skip で済ませない）
- [x] #3 pnpm test の全体実行を負荷をかけた状態で10回繰り返し、DlsiteEditor.test.tsx が1回も落ちない
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
原因: 失敗系3テストの待ち方の競合（テスト側）。(a) source_changed/dlsite_refetch_required: ダイアログは AnimatePresence の退場アニメ後に消えるのに、alert 出現直後に queryByText で同期的に不在を断言していた。負荷時はアニメ終了が遅れ『found <h2 id=dlsite-apply-title>』で失敗。(b) 例外(500): 非stale エラーではダイアログが開いたままで、Ark の hideOthers による aria-hidden が背面の alert に付くタイミングと alert 出現の順序が負荷で逆転し getByRole('alert') が見つからない（DOM上は alert 存在、祖先に aria-hidden）。修正: (a) を waitFor に、(b) を hidden:true に。対照: 修正前はCPU負荷60本で client 全体4回中3回 DlsiteEditor 失敗、修正後は10回0回。実装は変更なし。気付き: 例外時はダイアログが開いたまま、エラー文が背面に隠れる（UX要確認）。他ファイル(TagComboboxEscape, scanModal, SmartFolderDialogHost, LibrarySidebarPanel, appReconfiguringScreen, librarySortMenu, TagComboboxDismiss)も同負荷で落ちる。

追加対応: 例外でダイアログが開いたままの場合のエラーが背面(aria-hidden)に隠れる実装を直し、ダイアログ内に alert を出す（テストは hidden なしでダイアログ内を縛る）。AC3の10回のうち7回は client のみ（server は負荷でタイムアウトし run-p が client を止めるため）。対象が client のファイルなので妥当と統括判断。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
原因はテストが一瞬の状態（退場アニメ中のダイアログ、aria-hidden の付く順）を同期で断言していたこと。テストは状態を待つ形にし、例外時のエラーが開いたダイアログの背面に出て見えなかった実装を直して、エラーを取得結果に持たせてダイアログ内に出す（閉じると消える）。適用・キャンセルは softDisabled で二重適用しない。負荷（12コアに空ループ60本）で修正前4回中3回落ち、修正後10回（client のみ7回を含む）落ちないことを確認。master へ 53ac5e6a でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
