---
id: TASK-544.4
title: 作品ページでタイトル・タグ・関連URLをその場で編集し、元に戻せるようにする
status: To Do
assignee: []
created_date: '2026-12-03 15:47'
updated_date: '2026-12-03 15:48'
labels:
  - ui
dependencies:
  - TASK-544.3
parent_task_id: TASK-544
priority: high
ordinal: 673000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品ページの上で、タイトル・タグ・関連URLをその場で編集できるようにする。保存は1操作ごとに即時で、トーストの「元に戻す」で直前の1操作を取り消せる。作品編集ダイアログの一括 draft 保存と未保存の3択プロンプトの仕組みはここで撤去する。子3（TASK-544.3）の作品ページの上に作る。資料はメイン作業ツリーの tmp/redesign-work-page/（gitignore 下で worktree には無い）。モックの状態は mock.html のハッシュ名で示す。

対象: client/src/features/library/ui/preview/{WorkTagEditor,TagAddPopover,WorkEditTagsField,WorkEditUrlsField,useWorkEditDraft,useWorkEditTagsDraft,useWorkTagEditor}、WorkEditDialog.tsx 内の UnsavedChangesPrompt（ダイアログ本体は子3で外す）、features/library/model/workEditReconcile.ts の draft 部分（DLsite の適用で使う部分は子5の範囲）。棚卸しは inventory-code.md の §3。

仕様（モック: #tagadd・#title・#link・#toast、スクリーンショット mock-shots-v2/21-tagadd.png・22-title-edit.png・23-link-edit.png・27-toast.png・28-hover-tag.png・28-hover-title.png・28-hover-link.png）:
- タグ: ＋で今の候補ポップオーバー（候補・「「…」を追加」・候補なし）を開き、選ぶと追加。チップにホバーするとチップの内側に × が出て、押すと外れる。保護タグを外すときの確認ダイアログは今のまま
- タイトル: ホバーで横に小さな ✎、押すと入力欄。Enter・フォーカス外で保存、Esc で取り消し。変わっていなければ保存しない。IME 変換中の Enter・Esc では確定も取り消しもしない。タイトル全体はクリック対象にしない
- 関連URL: 行ホバーで ✎・×、見出し「関連URL」の横にホバーで ＋。ラベルとURLの入力はその場に出る。Enter で保存、Esc で取り消し（追加中の行なら消える）
- トースト: 「タグ「…」を追加しました」「タグ「…」を外しました」「タイトルを変更しました」「関連URLを追加しました」「関連URLを変更しました」「「ラベル」を削除しました」。どれも「元に戻す」付きで、押すと操作前の値に戻して保存する
- 右ペインには編集の入口を出さない
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 タグの ＋ で候補ポップオーバーが開いて選ぶと即時に保存され、チップにホバーで内側に出る × で即時に外せる。保護タグを外すときは確認ダイアログが出る（#tagadd・#toast）
- [ ] #2 タイトルはホバーで出る ✎ から入力欄になり、Enter・フォーカス外で保存、Esc で取り消し、変更がなければ保存しない。IME 変換中の Enter・Esc では確定も取り消しもしない（#title）
- [ ] #3 関連URLは行ホバーの ✎・×、見出し横の ＋ でその場で追加・変更・削除でき、Enter で保存、Esc で取り消す（#link）
- [ ] #4 タグ・タイトル・関連URLの各操作のあとに説明どおりの文言のトーストが「元に戻す」付きで出て、押すと操作前の値に戻って保存される
- [ ] #5 一括 draft 保存と未保存の3択プロンプトの仕組み（WorkEditTagsField・WorkEditUrlsField・useWorkEditDraft 系・UnsavedChangesPrompt の作品編集での利用）がコードから無くなっている
- [ ] #6 即時保存・元に戻す・IME 変換中の Enter を unit で押さえ、pnpm test:smoke が通る
<!-- AC:END -->
