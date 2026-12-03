---
id: TASK-543
title: TagComboboxEscape・scanModal・LibrarySidebarPanel の unit が一瞬の状態を同期で断言して負荷時に落ちる
status: Done
assignee: []
created_date: '2026-12-03 09:28'
updated_date: '2026-12-03 10:26'
labels:
  - test
  - client
dependencies: []
priority: medium
ordinal: 668000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-540 の負荷計測（12コアに空ループ60本、client 全体）で、DlsiteEditor と同じく一瞬だけ成り立つ状態を同期で断言しているために落ちる unit が3つ見つかった: TagComboboxEscape（IME 確定の Enter 後の toHaveValue）、scanModal（切替直後の getByRole("tabpanel")）、LibrarySidebarPanel（toHaveFocus）。同じ負荷で 5000ms のテストタイムアウトで落ちたもの（TagComboboxDismiss・SmartFolderDialogHost・appReconfiguringScreen・librarySortMenu）は、極端な負荷でのみ起き通常の全体実行での失敗記録が無く、時間を延ばす以外の直し方が無いため対象外。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 3ファイルそれぞれの失敗が、どの状態のどの順序に依存しているか根拠付きで特定されている
- [x] #2 待ち時間の延長・リトライ・skip ではなく、状態がそろうのを待つ形か実装の修正で直している。実装の問題が見つかった場合は実装を直す
- [x] #3 TASK-540 と同じ負荷で client 全体を5回流し、3ファイルが1回も落ちない
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
原因(全てテスト側、実装に不具合なし): (1) scanModal: 初回読み込みが LOADING_DELAY_MS(200ms)を超えるとスピナーが最低400ms出てタブパネルが存在せず、同期の getByRole('tabpanel') が失敗(DOMにtabpanel無しをログで確認)。findByRole で出現を待つ。(2) TagComboboxEscape: Enter 選択後 DOM の input 値が zag 側の同期で1フレーム遅れ、同期の toHaveValue('') が負荷で失敗。vi.waitFor に。(3) LibrarySidebarPanel: ホバー200msタイマー→オーバーレイ表示→フォーカスの2段が単一の waitFor(1000ms)に載っており、計装では通常 257ms、負荷下 570-680ms、全体実行では1000msを超えた。段階ごとに findByLabelText→waitFor(focus)へ。フォーカスは必ず到達する（実装不具合ではない）。検証: 修正前ブランチは負荷下で scanModal 等が落ち、修正後は client 全体5回で3ファイル0回（うち1回は未修正の DlsiteEditor のみ落ち、TASK-540 側で修正済み）。

LibrarySidebarPanel は表示→フォーカスを段階ごとに待つ形にしたため、待ちの予算は実質段階ごと（最大 2000ms）になった。各段は別の実在する状態で、表示だけ出てフォーカスが来ない回帰は引き続き落ちる
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
scanModal（useDelayedLoading の最低表示中は tabpanel が無い）、TagComboboxEscape（選択後の入力の消去が1フレーム遅れる）、LibrarySidebarPanel（表示とフォーカスを1つの1000ms で待っていた）を、状態がそろうのを待つ形にした。いずれもテスト側の問題でユーザーに見える不具合ではない。同じ負荷で client 全体5回、3ファイルとも落ちないことを確認。master へ 53ac5e6a でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
