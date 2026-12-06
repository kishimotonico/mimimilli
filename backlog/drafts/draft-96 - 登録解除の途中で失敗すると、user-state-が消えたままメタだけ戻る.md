---
id: DRAFT-96
title: 登録解除の途中で失敗すると、user state が消えたままメタだけ戻る
status: Draft
assignee: []
created_date: '2026-12-06 11:25'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
real/workRegister.ts の登録解除で deleteWorkUserState のあと removeInvalidMetaFile・replaceIdentityConflicts が失敗すると、メタは復元されるが user state（お気に入り・再生履歴）は消えたまま。復元も失敗すると作品の行が無いため次のスキャンが退避メタを削除しメタが失われる。TASK-564 のレビュー（review-565）で見つけた既存の問題で、TASK-564 の差分で悪化はしていない。DB 削除を1トランザクションにまとめる・順序を入れ替える等で、失敗時に元の状態へ戻る形を検討する
<!-- SECTION:DESCRIPTION:END -->
