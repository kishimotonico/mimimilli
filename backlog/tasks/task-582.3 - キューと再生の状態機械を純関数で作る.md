---
id: TASK-582.3
title: キューと再生の状態機械を純関数で作る
status: Done
assignee: []
created_date: '2026-12-10 17:50'
updated_date: '2026-12-10 18:29'
labels:
  - player
dependencies:
  - TASK-582.1
parent_task_id: TASK-582
priority: high
ordinal: 750000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0052 のデータモデル（印つきの平らな列）と操作を、React にも音声エンジンにも依らない純関数で作る。作品まるごとの展開（shared）、キューの操作、1トラックの再生の遷移、記録の決め方 recordWrites まで。配線はまだ変えない（TASK-582.4）。状態の形は TASK-582.4 の入力の列と TASK-582.6 の保存の両方から扱いやすく決める。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 shared に作品まるごとの展開関数があり、selectDefaultVariant で構成を選び、WholeMark（groupId・final・via）を付けた項目の列を返す
- [x] #2 キューの操作（置き換え、次に再生の直後・続けて押せば押した順、末尾に追加、並べ替え、見出し単位の移動、外す（現在の項目を含む）、この後を外す、再生できない項目を外す、前のキューに戻す1段）が ADR-0052 どおりに動く単体テストがある
- [x] #3 作品ページのトラック行の判定（同じ作品のまるごとで同じ groupId にあれば移る、なければ置き換え）の単体テストがある
- [x] #4 状態機械がエンジンへの命令と出来事を分けて返し、自然な終わり・次へ・エラーでの飛ばし・リピート3段・前へ3秒・空のキューへ足したら一時停止・再生できない項目を飛ばす（連続失敗に数えない）・準備の通信エラーで止まる、を単体テストで確かめる
- [x] #5 recordWrites が ADR-0052 の表どおりに最後に再生・続きから・聴了を返す（単独のトラックで続きからを書かない、final を自然に聴き終えたときだけ聴了、Files は何も書かない）
- [x] #6 遅れて届いた準備の結果を、状態を見て捨てる遷移のテストがある
- [x] #7 pnpm check && pnpm test が通る
<!-- AC:END -->
