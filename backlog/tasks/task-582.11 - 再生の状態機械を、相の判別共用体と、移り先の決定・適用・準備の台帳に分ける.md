---
id: TASK-582.11
title: 再生の状態機械を、相の判別共用体と、移り先の決定・適用・準備の台帳に分ける
status: Done
assignee: []
created_date: '2026-12-11 01:16'
updated_date: '2026-12-11 01:51'
labels:
  - player
  - architecture
dependencies: []
parent_task_id: TASK-582
priority: high
ordinal: 758000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計レビュー指摘5・6・13の一部。PlaybackState の status と slot（engineReady・trackEnded・autoplay）が同じ事実を別々に持ち、無効な組み合わせを型が禁じない。playbackMachine.ts は984行で、キューの編集・移動と再生・準備の台帳が1つの reduce に並び、step が moveTo を試し呼びする。振る舞いは変えずに形を整える。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 再生の相が1つの判別共用体（空／待機／準備待ち／読み込み中／再生中／一時停止／終端／エラーなど）になり、status は相から導く
- [x] #2 移り先を決める純関数（結果と飛ばした項目を返す）と、適用する処理が分かれ、試し呼びが無くなる
- [x] #3 準備の台帳（workPrepared・workChanged・prune・prefetch）が別モジュールの reducer に切り出される
- [x] #4 音量・速度・左右の入れ替えが状態機械の外へ出る
- [x] #5 既存の状態機械・サービス・保存のテストが、期待値を緩めずに通る（テストの書き換えは形の変更に限る）
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
