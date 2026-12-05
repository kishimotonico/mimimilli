---
id: TASK-554
title: スマートフォルダーを素早く切り替えると、検索欄に前の検索語が残る
status: To Do
assignee: []
created_date: '2026-12-05 17:38'
labels:
  - ui
dependencies: []
priority: medium
ordinal: 705000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の smoke で library.smoke.spec.ts:191「スマートフォルダーを切り替えるとチップと検索語が消える」が落ちた。fill から 180ms でフォルダーをクリックし、URL は /library/by-cv（q 無し）になったのに、検索欄の値は前の語のまま残った。見立て（未確認）: client/src/app/ui/TopBar.tsx:65 の draft は searchQuery（nav.view.q）が変わったときだけ effect で追従し、setSearchQuery は useLibraryNavigation.ts:136 で startTransition の中で走る。遅いと q の transition が commit される前に次の遷移が来て、view.q が空のまま変わらず effect が走らない。ローカルでは再現していない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 計装か遅延の注入で、検索語が残る順序を再現し、原因が証拠付きで実装メモにある
- [ ] #2 フォルダー・分類軸を切り替えたとき、検索欄が遷移先の検索語（無ければ空）に必ずそろう
- [ ] #3 library.smoke.spec.ts の該当テストを --repeat-each で回して毎回通る
<!-- AC:END -->
