---
id: TASK-548
title: 作品ページのDLsite取得でカバー画像だけ取れなかったとき、「同じでした」で終わらせず理由を伝える
status: Done
assignee: []
created_date: '2026-12-04 20:22'
updated_date: '2026-12-04 21:07'
labels:
  - dlsite
  - bug
dependencies: []
priority: medium
ordinal: 696000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品ページで DLsite 情報を取得したとき、カバー画像がキャッシュに無い（cover_not_cached）と、差分の判定 hasChanges（shared/src/dlsite.ts の computeDlsiteWorkDiff）はカバーを変更として数えない。ほかに差分が無いと useDlsiteLink.ts の取得処理は info トースト「DLsiteの情報は現在の内容と同じでした」だけを出して終わり、カバーが無い作品の利用者にはカバーが付かない理由が分からない。TASK-534 より前に登録されてカバーの無い作品で起きやすい。方針: 作品にカバーが無く、カバーが cover_not_cached のときは、差分が無くても警告として理由を伝える。作品にカバーがある場合と、DLsite にカバーが無い（no_cover）場合は従来どおり。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品にカバーが無く、DLsite のカバー画像を取得できず、ほかに差分が無いとき、警告トースト「DLsiteの情報は現在の内容と同じでした。カバー画像を取得できなかったため、カバーは付けられませんでした」を出す
- [x] #2 作品にカバーがあるとき、または DLsite にカバーが無い（no_cover）ときは、従来どおり info トースト「DLsiteの情報は現在の内容と同じでした」を出す
- [x] #3 差分があるときの確認ダイアログの挙動は変えない
- [x] #4 上の分岐を unit テストで押さえる
- [x] #5 pnpm check && pnpm test が通る
<!-- AC:END -->
