---
id: TASK-586.8
title: 記録の書き込みに出来事の時刻を付け、何回・どの順で届いても同じ結果にする
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 09:46'
labels:
  - server
  - player
dependencies: []
parent_task_id: TASK-586
ordinal: 774000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階7（設計の再レビューの N2）。聴了・続きから・最後に再生の書き込みに at を付け、user DB に resume_recorded_at を足し、server が二重・逆順の到着で同じ結果になるようにする。記録係から順番の仕掛けを外す。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 書き込みに出来事の時刻が付き、resume_recorded_at の migration がある
- [x] #2 二重に届いても、逆順に届いても server の結果が同じことをテストで確かめる
- [x] #3 記録係から、作品ごとの直列化など順番のための仕掛けが無くなる
- [x] #4 ADR-0052 と HANDOFF が今の形に書き換わっている
- [x] #5 pnpm check && pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
書き込み（続きから・聴了・最後に再生）に client の出来事の時刻 at を付け、work_states に resume_recorded_at を足した（user migration 0011）。server の規則は server/src/core/playRecordRules.ts に置き、real/fixture が共有する: 続きからは at が resume_recorded_at より新しいときだけ書く／聴了は last_completed_at を新しいほうにし、resume_recorded_at が聴了の at 以前なら続きからを消して resume_recorded_at を聴了の at にする（同時刻は聴了が勝つ）／最後に再生は新しいほうを残す。play-history の消去・書き戻しで resume_recorded_at は null。記録係からは作品ごとの直列化、聴了による続きからの間引き、pagehide の closing 分岐と checkpoint 引数を外し、時刻は同じタブで単調増加にした。応答が逆順に届いてもキャッシュが server と同じになるよう createRecordWriter が続きからを決めた時刻を作品ごとに覚える。ADR-0052 の記録の節と HANDOFF を書き換え。pnpm check && pnpm test 通過（server 1614 / client 2372）。

レビュー対応: 日時の正規化を shared の storedDateTimeSchema に寄せ（記録の at と play-history の書き戻し）、at が今＋5分より先なら 400、POST /resume と /completion は畳んだあとの resume と resumeRecordedAt を返し client のキャッシュはそれを入れる（古い応答は resumeRecordedAt で捨てる）。消去・書き戻しをはさむと順に依る例外を ADR-0052 に記載。pnpm check && pnpm test 通過（server 1620 / client 2381）、smoke 2本 43 passed。
<!-- SECTION:NOTES:END -->
