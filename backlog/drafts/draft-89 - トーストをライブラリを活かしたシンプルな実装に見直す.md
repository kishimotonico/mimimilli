---
id: DRAFT-89
title: トーストをライブラリを活かしたシンプルな実装に見直す
status: Draft
assignee: []
created_date: '2026-11-27 19:57'
labels:
  - ui
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-531（段階4）では、トーストを Ark の Toast に載せず、自作の単一ホスト（優先順位 error > action > notice、選ばれなかった要求の即時破棄、寿命、hover と focus での一時停止）を残して、ダイアログの上での重なりと操作可否だけを直した（doc-13 §6、ADR-0043 からの逸脱としてユーザー承認）。ユーザーは将来、ライブラリを十分に活かしたシンプルな実装にしたい意向。
見直すときの論点: 単一スロットと優先順位の規則を保つか、Ark の Toast（queue 型）の振る舞いに合わせて規則を変えるか。Ark Toast は試作していない。
前提: TASK-531.6（トースト）の完了後に、残った自作の規則を見て判断する。関連: TASK-531.6、doc-13、ADR-0043
<!-- SECTION:DESCRIPTION:END -->
