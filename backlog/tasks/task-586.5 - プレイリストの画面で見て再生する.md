---
id: TASK-586.5
title: プレイリストの画面で見て再生する
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 14:31'
labels:
  - client
  - library
  - player
dependencies: []
parent_task_id: TASK-586
ordinal: 771000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階4。作品まるごとの行とトラックの行、灰色の行と理由、合計時間、いま鳴っている印。行を押すと選択、ダブルクリックか行の ▶ で再生。再生・途中から・次に再生・末尾に追加。サイドバーの行の右クリックからも再生。灰色を除いて入れる。行の仮想化。モックが正。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 2種類の行と灰色の行（理由つき）、合計時間、いま鳴っている印が出る
- [x] #2 行を押すと選択、ダブルクリックか ▶ でその行から再生し、キューは項目の列で置き換わる
- [x] #3 次に再生・末尾に追加、サイドバーの行の右クリックからの再生ができる
- [x] #4 灰色の行はキューへ入れない
- [x] #5 モックとのスクショの比較が済んでいる
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
features/playlist に PlaylistItemList（仮想化。見出しも一覧と一緒にスクロールし、useVirtualList の scrollMargin と padding で位置を渡す）・PlaylistItemRow・PlaylistHeaderActions・PlaylistTitle を足した。選択は workSelection の純関数を項目 ID で使い、フォーカスでは選択を変えない。キューへの入口は entities/player の useEnqueueRequest に切り出し（usePlayWork と共有）。灰色の項目は playableItems で列から除く。サイドバーの右クリックの再生・キューに追加はいつも有効で、実行時に項目を取り直し、再生できるものが無ければトーストで知らせる。行の ▶ への置き換えは :hover と :focus-visible だけ。シャッフル再生は常に無効（TASK-586.7）。再生できない項目を外す・外す・並べ替え・Delete は TASK-586.10。
<!-- SECTION:NOTES:END -->
