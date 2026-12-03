---
id: TASK-538
title: 未登録の候補を全件追加し終えたとき、別のタブへ移っていたら新規作品タブへ切り替えない
status: Done
assignee: []
created_date: '2026-12-03 01:44'
updated_date: '2026-12-03 02:49'
labels:
  - ui
  - scan
dependencies: []
priority: low
ordinal: 666000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
スキャンの未登録タブで最後の候補を追加し、処理を待つあいだに別のタブ（要対応など）へ移ると、追加の完了時に残り0件の判定で新規作品タブへ切り替わり、利用者が選んだタブを上書きする（ScanModal の handleUnregisteredRegistered、remainingCandidates === 0 で無条件に setActiveTab("newWorks")）。完了時点でまだ未登録タブを見ている人だけを新規作品タブへ案内し、別のタブへ移った人のタブは変えない。完了のトースト（「{名前}を追加しました」）は従来どおりどちらでも出るので、文言の追加はしない。フォーカス移し（未登録パネルにフォーカスがあったときだけ選択中のタブへ移す）は TASK-532 の形のまま。範囲外: 一部失敗時の挙動、着地（landingTab）、スキャン完了後の自動移動。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 完了時に未登録タブを選んでいれば、従来どおり新規作品タブへ切り替わり、フォーカス移しも従来どおり動く
- [x] #2 追加の処理中に別のタブへ移っていれば、完了してもそのタブのままで、フォーカスも動かない。完了のトーストは出る
- [x] #3 上の2つを unit で縛る（登録 API の応答を待たせて途中でタブを移す形）
- [x] #4 pnpm check && pnpm test と、スキャンに関わる smoke（library・needsAttention・unregisteredDlsite）が通る
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
未登録の候補を全件追加し終えたとき、完了時点で未登録タブを選んでいるときだけ新規作品タブへ切り替えるようにした（フォーカス移しは従来どおりその分岐の中）。追加の処理中に別のタブへ移った人のタブとフォーカスは変えず、完了のトーストだけが出る。完了時の選択中タブは useLatest で読む。検証: 追加中に要対応へ移るケースの unit（修正を外すと落ちる）、pnpm check && pnpm test（1842件）、スキャン関連 smoke（library・needsAttention・unregisteredDlsite、ネットワーク変化で落ちた回は静かな窓で再実行）。Fable の最終レビューを通過。
<!-- SECTION:FINAL_SUMMARY:END -->
