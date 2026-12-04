---
id: TASK-545.6
title: 作品のタグを正本の順で返す（real アダプタで並びが保たれていない）
status: Done
assignee: []
created_date: '2026-12-04 07:16'
updated_date: '2026-12-04 07:34'
labels: []
dependencies: []
parent_task_id: TASK-545
priority: medium
ordinal: 682000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
real アダプタの作品詳細・一覧の tags は work_tags を並び順なしで読むため、tags テーブルの id 順で返る。正本（mimimilli.json）の順と食い違い、fixture とも挙動が違う。TASK-545.1 の「保存の応答を詳細キャッシュへ書き戻す」「外したタグを元の位置へ戻す」は、tags が正本の順で返ることを前提にしている。対象は server の catalog スキーマ・投影・読み取りと契約テスト。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 work_tags が作品内の並び順を持ち、投影のたびに正本の順で書かれる（drizzle のマイグレーションを生成する）
- [x] #2 real の作品詳細と作品一覧の tags が正本の順で返る
- [x] #3 契約テスト: real と fixture の両方で、tags を並べ替えて保存すると詳細と一覧が同じ順で返る。タグを足すと末尾に付く
- [x] #4 既存の作品の並びをそろえる手動の手順（再スキャンなど）を ADR に書く。移行処理はコードに入れない
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
一覧の応答（WorkListItem）には tags が無いので、契約テストが縛るのは作品詳細とエクスポートの tags。全作品を読む経路は並べ替えのぶん遅くなる（8000作品×12タグで 131ms→229ms の計測）が、(work_id, position) の索引は書き込みが増えるので入れない。
<!-- SECTION:NOTES:END -->
