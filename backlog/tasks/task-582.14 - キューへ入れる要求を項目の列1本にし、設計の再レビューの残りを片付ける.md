---
id: TASK-582.14
title: キューへ入れる要求を項目の列1本にし、設計の再レビューの残りを片付ける
status: Done
assignee: []
created_date: '2026-12-11 03:05'
updated_date: '2026-12-11 03:45'
labels:
  - player
  - architecture
dependencies: []
parent_task_id: TASK-582
priority: high
ordinal: 761000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計の再レビュー（/tmp/claude-1000/s/573137399354/scratchpad/design-review-2/review.md）の N1・N3〜N8。QueueItems が works の列／track 1つ／files の列の種類ごとで、作品とトラックの混ざった列（プレイリスト）や複数トラックのドロップを1回で頼めず、QueueStart が先頭の作品にしか効かない。ほかに ADR の食い違い、pagehide の暗黙の約束、reset 後の送信中の書き込み、label の長さが準備の結果に勝つ、client 専用の型が shared にある、パネルの閉じる判定に残るセレクタ。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 QueueRequest の入れるものが、作品・トラック・ファイルの項目が混ざってよい列1本になり、始める位置は「何番目の項目をどう始めるか」で指定できる（単体テスト: 作品とトラックが混ざった列、2番目の作品の続きからで置き換え）
- [x] #2 ADR-0052 の3か所（再試行の上限、drain の上限、expandWholeWork の置き場）が実装と一致する
- [x] #3 pagehide の送信が record の約束に頼らず、記録係の入口1つで完結する。reset のあとに届いた送信中の書き込みの成功はキャッシュへ書かない（単体テスト）
- [x] #4 キューの一覧の長さは、準備の結果があればそれを、無ければ label を使う
- [x] #5 WholeMark・TrackLabel・expandWholeWork のうち client だけが使うものは client へ移り、shared には server と共有するものだけが残る
- [x] #6 useQueuePanelDismiss.ts からほかの部品のクラス名とセレクタが消える
- [x] #7 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
検証: pnpm check 通過、pnpm test 通過（server 1604 pass / client 2362 passed）、pnpm test:smoke 150 passed（1回目は queryFilterModal の幅 139.48 vs 140 の1件が負荷下で落ち、単独 --repeat-each 3 で12件通過、2回目のフル実行で150件通過）。N8 は data- 属性でなく、閉じたクリックに印を付ける形（layerDom の markDismissClick / isDismissClick）にした。展開 API に { kind: "tracks", trackIds } を足した。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
QueueRequest を作品・トラック・ファイルの項目が混ざってよい列1本にし、始める位置を QueueStart（項目の頭から／作品の項目をどう始めるか）で指定する形にした。トラックの項目は作品ごとにトラック ID の集合1つで展開する。記録係は pagehide を flushOnPageHide の1つの入口で完結させ、reset で送信中を止めてキャッシュへの反映を捨てる。一覧の長さは準備の結果を優先。WholeMark・TrackLabel を client へ移した。キューのパネルの閉じる判定から集中モードのセレクタを外した。ADR-0052・HANDOFF を合わせた。
<!-- SECTION:FINAL_SUMMARY:END -->
