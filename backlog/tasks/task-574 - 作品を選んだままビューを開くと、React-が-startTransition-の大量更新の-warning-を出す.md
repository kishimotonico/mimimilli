---
id: TASK-574
title: 作品を選んだままビューを開くと、React が startTransition の大量更新の warning を出す
status: To Do
assignee: []
created_date: '2026-12-07 21:49'
labels:
  - bug
  - client
dependencies: []
priority: medium
ordinal: 742000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品を選んだ状態（URL に ?work= がある）でサイドバーやパレットから別のビューを開くと、console に React の warning『Detected a large number of updates inside startTransition. If this is due to a subscription please re-write it to use React provided hooks…』が毎回1件出る。作品を選んでいないときは出ない。

再現（fixture）: /library/all を開く → 作品を1つ押す（?work=RJ501006）→ サイドバーの『お気に入り』を押す。

スタック: startTransition ← run（entities/library/ui/LibraryNavigationProvider.tsx の run）← openFolder ← LibrarySidebarSection の onOpenFolder ← LibrarySidebarPanel の onSelect。

feat/library-search-bar の 8f6b76a7（TASK-572.15 を集約した時点）と e699be79（TASK-572.16）の両方で 3/3 再現。master で出るかは未確認。選択中の作品（詳細パネル）を外す更新が、遷移の transition の中で購読経由の大量の更新になっていると見ている（未検証）。原因を計装で確かめてから直す。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 再現手順で console に startTransition の warning が出ない
- [ ] #2 原因（どの購読・どの更新が transition の中で走るか）を計装で特定し、実装メモに残す
- [ ] #3 作品を選んだままビューを開いたとき、選択の解除と一覧の切り替えが1回の遷移で済む（再レンダー回数を計装で確かめる）
- [ ] #4 pnpm check・pnpm test が通る
<!-- AC:END -->
