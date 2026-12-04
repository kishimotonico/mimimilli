---
id: TASK-545.5
title: workDetail 系の識別子とコメントの旧称を「作品ページ」にそろえる
status: Done
assignee: []
created_date: '2026-12-04 06:32'
updated_date: '2026-12-04 07:37'
labels: []
dependencies:
  - TASK-545.1
  - TASK-545.2
  - TASK-545.3
  - TASK-545.4
parent_task_id: TASK-545
priority: low
ordinal: 681000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
機械的な改名。ほかの4本を統合したあとに行う。query 名の workDetailQuery（GET /works/:id）は対象外。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 WorkDetailPatchScope は右ペイン用と分かる名前になっている
- [x] #2 WorkDetailPage・WorkDetailBreadcrumbs・openWorkDetailAtom・workDetailIdAtom・leaveMissingWorkDetail・onOpenWorkDetail・AppMode の workDetail が「作品ページ」の名前にそろっている
- [x] #3 client/src のコメントと警告文に残る「作品詳細」「再生中の層」の旧称が現在の呼び名になっている。server/tests の DlsiteEditor への言及も直っている
- [x] #4 docs の現役の記述（HANDOFF・ARCHITECTURE・design-system・ADR-0043・ADR-0044）が新しい名前と合っている
<!-- AC:END -->
