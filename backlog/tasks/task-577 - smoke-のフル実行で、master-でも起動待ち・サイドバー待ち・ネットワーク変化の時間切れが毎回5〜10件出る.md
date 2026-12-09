---
id: TASK-577
title: master の smoke を、全件で毎回通る状態にする
status: To Do
assignee: []
created_date: '2026-12-07 13:13'
updated_date: '2026-12-09 07:21'
labels:
  - client
  - test
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-07、TASK-572 の作業中に計測。master 0ea3c3a6 の pnpm test:smoke 全件1回で 113 passed / 5 failed（warmUp 90s 超過2・.mll-sidebar 20s 不出現1・ERR_NETWORK_CHANGED 1・テスト30s超過1）。作業ブランチ3回も 6・6・9件で同じ種類。落ちるテストは毎回違い（library・needsAttention・identityConflictSingleFile・saveSearch など）、単独で流すと必ず通る。計測時の load average は 3〜13、swap 3GB 使用（同じホストで claude のセッションが十数本常駐）。TASK-518 の d1〜d10（10連続 pass）当時より環境が重い。ログ: /tmp/claude-1000/s/160860458563/scratchpad/smoke-baseline/smoke.log ほか。要件未定の点: 負荷・メモリ圧迫のせいと割り切るか、warmUp 90s を超えるほど遅くなる原因（swap か、ネットワーク変化の検知か）を計測で切り分けるか。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 master で pnpm test:smoke の全件を、ほかに重い処理が無い状態で3回続けて流し、毎回全件が通る。または、落ちたものが Vite の起動に限った揺れ（warmUp の超過）だけで、その件数と時刻が実装メモに残っている
- [ ] #2 落ちたテストを1件ずつ、製品・spec の不具合か、環境（負荷・ネットワーク変化・Vite の起動）かに分け、根拠（ログ・計装の値）と一緒に実装メモに残している
- [ ] #3 製品・spec の不具合として再現したものは直り、それぞれに直したコミットがある
- [ ] #4 pnpm check・pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09、TASK-572 のポストモーテムで方針を決めた。製品や spec の不具合として再現するものはここで直す。Vite の起動に限った揺れ（warmUp の超過など）は直さず、本番ビルドで smoke を流すタスクの比較の材料に残す。サイドバーのタイムアウトだけでは環境由来と断定しない。ERR_NETWORK_CHANGED の注記は client/tests/smoke/networkChange.ts にすでにある。計画: /tmp/claude-1000/s/160860458563/scratchpad/postmortem/plan.md（消えている可能性あり）。
<!-- SECTION:NOTES:END -->
