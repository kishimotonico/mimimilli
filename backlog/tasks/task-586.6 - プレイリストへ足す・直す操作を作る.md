---
id: TASK-586.6
title: プレイリストへ足す入口と検索パレットを作る
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 14:44'
labels:
  - client
  - library
dependencies: []
parent_task_id: TASK-586
ordinal: 772000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階5の前半。作品とトラック行のメニューに「プレイリストに追加 ▸」（ピン留め→最近足した順、11件以上で絞り込み、新しいプレイリスト…のダイアログ）。追加のトーストと元に戻す。検索パレットにプレイリストを出す。登録解除の確認の文言。画面の中の編集は TASK-586.10。モックが正。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品とトラック行のメニューから既存・新しいプレイリストへ足せ、トーストで元に戻せる
- [x] #2 登録解除の確認に、プレイリストからも消えることが出る
- [x] #3 pnpm check && pnpm test と pnpm test:smoke が通る
- [x] #4 検索パレットでプレイリストを探して開ける（非表示のものも）
- [x] #5 モックとのスクショの比較が済んでいる
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
再レビュー対応: 登録解除の確認は fetchQuery で引き終わってから開く（useFetchInPlaylists、失敗時は文言なしで開く）。containing の workIds 上限を外した。renderWithProviders を helpers/render.tsx に集約。feat/playlist へ rebase 済み（衝突なし）。
<!-- SECTION:NOTES:END -->
