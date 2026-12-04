---
id: TASK-545.4
title: 作品ページの表示の細部を直す（トラック0件、帯の当たり判定、タグの+N、文言、テストのガード）
status: Done
assignee: []
created_date: '2026-12-04 06:32'
updated_date: '2026-12-04 07:14'
labels: []
dependencies: []
parent_task_id: TASK-545
priority: medium
ordinal: 680000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
対象は WorkPage.tsx・WorkTrackList.tsx・WorkTags.tsx・WorkStatusWarnings.tsx・WorkPageActions.tsx・WorkDlsiteField.tsx・DlsiteApplyDialog.tsx・work-page.css・work-preview.css・スキャンモーダルの文言・design-system.md と対応する unit・smoke。WorkTitleEditor.tsx と useWorkPageEditor.ts は 545.1 が持つので触らない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 トラックが0件の作品でも、広い幅で情報欄が右の列に出る。トラックの見出しと「トラックなし」の1行が出る
- [x] #2 作品ページの先頭で、1行目のトラックの上端までホバーとクリックが効く
- [x] #3 折り畳まれているタグにタグを足すと、足したタグが見える。「+N」は design-system.md とモックどおり等幅・ink-2 で、タグと見分けがつく
- [x] #4 保護タグの確認は「外す」の語にそろう。スキャンモーダルのツールチップは「作品ページを開く」。作品ページ上の DLsite の警告は「情報欄のDLsiteから」で始まる。「ファイルで開く」のアイコンは1種類
- [x] #5 右ペインにタグの × が出ないことを見る unit と smoke が、今の名前（外す）に当たる。「その他」ボタンの smoke のロケータは DOM の順に頼らない
- [x] #6 smoke を足す: トラックの多い作品で、再生バーが出ている間も作品ページの最後のトラックまでスクロールで届く
- [x] #7 DLsite 行と関連URL行のホバーの地の右端、右ペインの長いタイトルの4行省略、適用ダイアログの文字色と寸法を実機で確かめ、ずれていれば直す。design-system.md の × の説明を実装に合わせる
<!-- AC:END -->
