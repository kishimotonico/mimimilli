---
id: TASK-537
title: DLsite取得のリクエスト間隔を縛る real テストが負荷時に落ちる原因を切り分けて直す
status: Done
assignee: []
created_date: '2026-12-02 23:31'
updated_date: '2026-12-03 13:08'
labels:
  - test
  - server
dependencies: []
priority: medium
ordinal: 665000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
server/tests/real/dlsite.test.ts:751 の「DLsite取得はタイトル・タグを自動適用せず…」が、requestIntervalMs: 40 に対して 'request interval: 21ms' で落ちた（2026-12-03、TASK-533 の worktree で pnpm test をホスト高負荷中に実行。直後の再実行では通過。TASK-533 は server を変更していない）。計測はモックの html コールバックで Date.now() を記録しているため、1件目の呼び出しが負荷で遅れると間隔が縮んで見えるだけなのか、スケジューラが間隔を守らない実バグなのかが未確定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 失敗の原因が、テストの計測の仕方によるものか、スケジューラが間隔を守らない不具合かを、根拠付きで特定している
- [x] #2 原因に応じて、テストの計測かスケジューラのどちらかを直している（待ち時間を延ばすだけ・リトライ・skip で済ませない）
- [x] #3 CPU 負荷をかけた状態で該当テストを20回連続実行し、すべて通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
保証区間はスケジューラの開始→開始(nextStartAt=startedAt+interval、startedAtはoperation()直前)。旧テストはモックhtmlコールバックのDate.now()を測っており、startedAtからコールバックまでのずれ(d1,d2)が混ざり間隔が40+d2-d1になっていた(測り方のずれ。ずれの実測値は未取得)。再現率は負荷下で全体実行1/23(29ms)、単独0/40。実装側はsleep後にnow()を再確認せず、早く発火したタイマーで間隔が割れうる点も直した(起床ごとに残りを再計算)。テストは偽の時計(now/sleep)で決定的に断言し、スケジューラのunitにsleepが早く戻るケースを追加(旧実装では[0,70,140]で落ちる)。検証: 負荷下で該当2ファイル20回0失敗、check/test全通過。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
スケジューラは前の開始から次の開始までの間隔を保証していた。旧テストはモックのコールバックで時刻を測っていたので、1件目が負荷で遅れると間隔が縮んで見えていた（全体実行で 1/23、単独 0/40）。テストは偽の時計でスケジューラの開始時刻の間隔を測る形にした。あわせて、スケジューラが起床のたびに残りの待ち時間を計算し直し、開始の直前に必ず期限を確かめるようにした。タイマーが早く戻っても間隔を割らない。負荷下で20回すべて通過した。master へ 4566d6f0 でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
