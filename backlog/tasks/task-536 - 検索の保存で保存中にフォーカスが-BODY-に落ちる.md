---
id: TASK-536
title: 検索の保存で保存中にフォーカスが BODY に落ちる
status: Done
assignee: []
created_date: '2026-11-30 06:21'
updated_date: '2026-12-03 10:26'
labels:
  - ui
dependencies: []
priority: low
ordinal: 664000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
検索の保存（SmartFolderDialog）の「複製」などで保存すると、保存中に名前の入力欄が disabled になってフォーカスが BODY に落ち、保存が終わってダイアログを閉じるときに戻し先へ戻る。BODY にいる約66ms のあいだ、キーが背後へ届くおそれがあり、フォーカスの見た目も一瞬消える。2026-11-30 の TASK-531.4 の実ブラウザ計測で原因を確かめた（閉じる遷移ではなく、保存中の disabled が原因）。案は保存中の入力を disabled でなく readOnly か aria-disabled にすること。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 検索の保存の「複製」と新規保存で、保存中から閉じるまでにフォーカスが BODY を経由しない（focusin の記録で確かめる、各3回）
- [x] #2 保存中は名前の入力を編集できず、二重に保存されない
- [x] #3 保存に失敗したとき、フォーカスがダイアログの中に残る
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
検索の保存で、保存中の名前欄を readOnly、保存ボタンを softDisabled にしてフォーカスが BODY を経由しないようにした。開いた元が消える新規保存では Modal の fallbackFocus で保存したサイドバー行（data-sidebar-row と aria-current）、無ければ結果面（data-results-pane）へ戻す。unit は readonly・aria-disabled の形と二重保存なしを、smoke は保存中から戻し先に着くまで毎フレーム activeElement が body でないことと戻し先を縛る。Opus の副作用レビュー、Fable の最終レビュー、Codex レビューの指摘を直し、統合ブランチで pnpm check && pnpm test とフル smoke を確認。master へ 53ac5e6a でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
