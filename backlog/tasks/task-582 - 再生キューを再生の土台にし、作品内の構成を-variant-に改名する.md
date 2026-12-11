---
id: TASK-582
title: 再生キューを再生の土台にし、作品内の構成を variant に改名する
status: Done
assignee: []
created_date: '2026-12-10 17:49'
updated_date: '2026-12-11 05:26'
labels:
  - player
  - architecture
dependencies: []
priority: high
ordinal: 747000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0051（作品内の構成を variant に改名）と ADR-0052（再生キューを再生の唯一の土台にする）を実装する親タスク。統合ブランチは feat/play-queue。合意の経緯は backlog doc-18・doc-19、UI はキューの UI のモック第3版（scratchpad の mock-v3.html を artifact で公開）が正。子タスク T1〜T8 を順に入れ、全部入ってから master へマージする（マージはユーザーの確認後）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 子タスクがすべて完了し、feat/play-queue の最終レビューを通っている
- [x] #2 ユーザーが実際のアプリでキューを試せる状態になっている
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
feat/play-queue を master へマージした（7fedd5f0）。子タスク 582.1〜582.15 を完了し、Fable の設計レビュー2回と最終レビューを通した。最終の状態で check、test（server 1604・client 2370）、smoke 150 が通過。残りは DRAFT-81（作品横断のプレイリスト）・DRAFT-99（ドラッグ＆ドロップでの追加）・TASK-583（smoke の 0.5px のずれ）と、設計の再レビューで様子見にした N2・N9・N11〜N13。
<!-- SECTION:FINAL_SUMMARY:END -->
