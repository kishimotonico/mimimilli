---
id: DRAFT-90
title: '保護タグを外したあとのフォーカスの smoke（dialogFocus.smoke.spec.ts:43）がフルの smoke で1回落ちた'
status: Draft
assignee: []
created_date: '2026-12-05 00:47'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-05 のフルの smoke で「作品ページで保護タグを確認して外すと、チップが消えてもフォーカスはタグの ＋ へ移る」が1回落ちた。失敗の内容は残っていない（次の実行で上書き）。TASK-546 のついでに再現を試したが、単独20回・playerDock と並べて48回・CPU 負荷を足して30回、すべて通過。計装では、保存完了後の WorkTags.tsx の afterRemove の時点で「タグを追加」は有効かつ接続済みで、focus() が効いていた。

未確認の疑い: 「タグを追加」へフォーカスを移す経路が2つある（WorkTags.tsx の afterRemove による保存完了後の focus() と、DialogLayer.tsx の finalFocusEl: resolveReturnTarget による fallbackFocus）。ダイアログの退出中は inert になるので、両者の順序が負荷でずれたときだけ揺れる余地がある（推測で、証拠はない）。

次に落ちたら、エラー全文と trace（--trace retain-on-failure）を取り、どの expect で何にフォーカスがあったかを確かめてからタスクにする。
<!-- SECTION:DESCRIPTION:END -->
