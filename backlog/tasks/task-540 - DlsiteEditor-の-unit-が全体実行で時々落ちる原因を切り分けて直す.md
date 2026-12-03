---
id: TASK-540
title: DlsiteEditor の unit が全体実行で時々落ちる原因を切り分けて直す
status: To Do
assignee: []
created_date: '2026-12-03 04:02'
labels:
  - test
  - client
dependencies: []
priority: medium
ordinal: 667000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
client/tests/unit/DlsiteEditor.test.tsx の失敗系のテスト（「失敗: 適用が例外を投げても…」、dlsite_refetch_required・source_changed の失敗テスト）が、pnpm test の全体実行で時々落ちる（2026-12-03、TASK-539 の作業中に観測）。担当の計測では、「失敗: 適用が例外を投げても…」は master で8回中2回、TASK-539 のブランチで8回中4回落ち、ファイル単体の実行では8回とも通った。master でも落ちるので TASK-539 の変更が原因ではないと判断したが、原因（負荷時のタイミング依存、テスト間の状態の持ち越し等）は未確定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 落ちる原因を、根拠付きで特定している
- [ ] #2 原因に応じてテストか実装を直している（待ち時間を延ばすだけ・リトライ・skip で済ませない）
- [ ] #3 pnpm test の全体実行を負荷をかけた状態で10回繰り返し、DlsiteEditor.test.tsx が1回も落ちない
<!-- AC:END -->
