---
id: TASK-536
title: 検索の保存で保存中にフォーカスが BODY に落ちる
status: To Do
assignee: []
created_date: '2026-11-30 06:21'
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
- [ ] #1 検索の保存の「複製」と新規保存で、保存中から閉じるまでにフォーカスが BODY を経由しない（focusin の記録で確かめる、各3回）
- [ ] #2 保存中は名前の入力を編集できず、二重に保存されない
- [ ] #3 保存に失敗したとき、フォーカスがダイアログの中に残る
<!-- AC:END -->
