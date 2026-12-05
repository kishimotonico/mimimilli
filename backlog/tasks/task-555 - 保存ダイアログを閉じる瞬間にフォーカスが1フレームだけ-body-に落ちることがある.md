---
id: TASK-555
title: 保存ダイアログを閉じる瞬間にフォーカスが1フレームだけ body に落ちることがある
status: To Do
assignee: []
created_date: '2026-12-05 17:38'
labels:
  - ui
dependencies: []
priority: medium
ordinal: 706000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の smoke で saveSearch.smoke.spec.ts:157 が、最後の集計 expect(await bodyFrames()).toBe(0) で 1 になり落ちた（どのラウンドかは trace から特定できず）。見立て（未確認）: ダイアログが閉じてから戻り先へフォーカスが移るまでに rAF が1回挟まる（client/src/shared/ui/dialog/DialogLayer.tsx:88 の finalFocusEl）。負荷が高いと起きやすい。ローカルでは再現していない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 閉じる瞬間に body を経由するかを、遅延の注入か計装で再現し、原因が実装メモにある
- [ ] #2 アプリ側で、閉じるときにフォーカスが body を経由しない（できないなら理由を残し、テストの観測を閉じたあとの戻り先の断言に変える）
- [ ] #3 saveSearch.smoke.spec.ts の該当テストを --repeat-each で回して毎回通る
<!-- AC:END -->
