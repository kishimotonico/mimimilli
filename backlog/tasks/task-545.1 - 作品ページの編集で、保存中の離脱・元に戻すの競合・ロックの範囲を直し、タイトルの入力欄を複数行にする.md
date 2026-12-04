---
id: TASK-545.1
title: 作品ページの編集で、保存中の離脱・元に戻すの競合・ロックの範囲を直し、タイトルの入力欄を複数行にする
status: Done
assignee: []
created_date: '2026-12-04 06:31'
updated_date: '2026-12-04 07:26'
labels: []
dependencies: []
parent_task_id: TASK-545
priority: medium
ordinal: 677000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
対象は useWorkPageEditor.ts・WorkTitleEditor.tsx・WorkUrlsField.tsx・useDlsiteLink.ts・workCacheUpdates.ts と対応する unit。WorkTags.tsx は 545.4 が持つので触らない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 保存中に作品ページを離れたあと保存が失敗すると、離脱後もエラーのトーストが出る。成功したときは「元に戻す」のトーストを出さない。DLsite の「現在の内容と同じでした」も離脱後は出さない
- [x] #2 タイトルと関連URLの「元に戻す」は、送信前に正本を読み直してから相手の値を照合する。無関係な項目が他で変わっただけなら戻せる
- [x] #3 関連URLの編集行は、その行が他で変わっていたら行を閉じ、エラーのトーストで知らせる
- [x] #4 タグを外して「元に戻す」と、元の位置に戻る
- [x] #5 保存のロックは正本の書き込みが終わった時点で解ける。一覧などの取り直しの完了は待たない。保存で止めた編集が読み直しで解ける既存の約束は保つ
- [x] #6 タイトルの入力欄は内容に合わせて高さが伸び、長いタイトルが折り返して全文見える。Enter で保存し、改行は入らない
- [x] #7 unit を足す: タイトルの空・空白のみ・前後の空白、保存中に「元に戻す」を押した経路、保存中の離脱（成功・失敗）、無関係な変更のあとの「元に戻す」
<!-- AC:END -->
