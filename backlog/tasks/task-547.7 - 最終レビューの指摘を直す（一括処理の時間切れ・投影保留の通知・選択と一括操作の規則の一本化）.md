---
id: TASK-547.7
title: 最終レビューの指摘を直す（一括処理の時間切れ・投影保留の通知・選択と一括操作の規則の一本化）
status: Done
assignee: []
created_date: '2026-12-04 13:37'
updated_date: '2026-12-04 16:01'
labels:
  - library
dependencies: []
parent_task_id: TASK-547
ordinal: 692000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
feat/work-selection の Fable の最終横断レビュー（2026-12-04）の指摘への対応。サーバー: 一括タグ・一括登録解除の時間切れとイベントループの占有、一括タグの投影保留を結果で返す。クライアント: 右クリックのキーボード起動を zag の CONTEXT_MENU 送信にする、一覧の条件のキーを1つにする、選択と全件IDの積を LibraryViewBody に寄せる、一覧のキー入力を1か所にする、対象の決め方を1つの関数にする、登録解除のフローを表示の切り替えで作り直されない位置へ上げる、ほか細部。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 一括タグ・一括登録解除のルートが idleTimeout で切れず、処理中も一定件数ごとにイベントループへ返す
- [x] #2 一括タグの結果で投影保留の作品が分かり、トーストで伝わる
- [x] #3 右クリックメニューのキーボード起動が合成イベントの出し直しではなく zag への CONTEXT_MENU 送信になっている
- [x] #4 選択の寿命・全件選択の取得・登録解除の後始末が同じ「一覧の条件のキー」を使い、ソートの変更では捨てない
- [x] #5 選択と全件IDの積、対象の決め方、一覧のキー入力がそれぞれ1か所にまとまっている
- [x] #6 登録解除の処理中にリスト・グリッドを切り替えても、再実行の抑止と後始末が保たれる
- [x] #7 pnpm check && pnpm test と関係する smoke が通る
<!-- AC:END -->
