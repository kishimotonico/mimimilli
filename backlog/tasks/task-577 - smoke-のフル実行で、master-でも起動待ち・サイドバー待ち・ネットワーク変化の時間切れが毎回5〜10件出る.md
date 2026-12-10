---
id: TASK-577
title: master の smoke を、全件で毎回通る状態にする
status: Done
assignee: []
created_date: '2026-12-07 13:13'
updated_date: '2026-12-10 15:05'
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
- [x] #1 master で pnpm test:smoke の全件を、ほかに重い処理が無い状態で3回続けて流し、毎回全件が通る。または、落ちたものが Vite の起動に限った揺れ（warmUp の超過）だけで、その件数と時刻が実装メモに残っている
- [x] #2 落ちたテストを1件ずつ、製品・spec の不具合か、環境（負荷・ネットワーク変化・Vite の起動）かに分け、根拠（ログ・計装の値）と一緒に実装メモに残している
- [x] #3 製品・spec の不具合として再現したものは直り、それぞれに直したコミットがある
- [x] #4 pnpm check・pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09、TASK-572 のポストモーテムで方針を決めた。製品や spec の不具合として再現するものはここで直す。Vite の起動に限った揺れ（warmUp の超過など）は直さず、本番ビルドで smoke を流すタスクの比較の材料に残す。サイドバーのタイムアウトだけでは環境由来と断定しない。ERR_NETWORK_CHANGED の注記は client/tests/smoke/networkChange.ts にすでにある。計画: /tmp/claude-1000/s/160860458563/scratchpad/postmortem/plan.md（消えている可能性あり）。

2026-12-09 実装担当の計測（worktree task-577、master 5954d060 起点。ip monitor を 16:31〜16:52 に並行記録）。
smoke 全件の結果（開始時刻 / 所要 / 開始時 load average 1分値）:
- 1回目 16:31:45 / 3.7分 / 1.6 → 136 passed（終了時 load 21）
- 2回目 16:35:31 / 4.4分 / 21.0 → 135 passed / 1 failed（saveSearch の保存中フォーカス: テスト30s超過）
- （修正 9cf62a8a のあと）3回目 16:41:11 / 3.2分 / 11.8 → 138 passed
- 4回目 16:44:26 / 4.2分 / 11.8 → 136 passed / 2 failed（scanEntry・unregisteredDlsite 先頭: warmUp 90s 超過。どちらも注記『ホストのネットワーク変化 ERR_NETWORK_CHANGED』付き）
- 5回目 16:48:42 / 3.2分 / 4.1 → 138 passed
free -g は used 5〜7GB・available 8〜10GB・swap 3GB 使用で、どの回もほぼ同じ。
落ちた3件の分類:
1. saveSearch『保存・複製の保存中にフォーカスが body を経由せず…』（2回目）: spec の不具合。1本のテストが複製・新規保存（開）・新規保存（閉）の3シナリオ×3周=9周を回し、正常時でも 21.6s（1回目の実測）で既定30s の上限に近い。失敗時のページスナップショットは最終シナリオの最後の周（名前=保存2-…）で、ダイアログの閉じ待ち中にテストが時間切れ（32.3s）。負荷で遅くなっただけで製品の挙動の不具合は見えない。直し: シナリオごとの3テストに分割（9cf62a8a）。分割後は各 7〜10s。
2・3. scanEntry・unregisteredDlsite（4回目）: 環境。Vite の起動の揺れ + ネットワーク変化。warmUp が 90s 期限切れ（89905ms 待機）で、テスト本体に入る前の失敗。ip monitor に 16:47:08 と 16:47:14 の eth0 の Deleted（inet 192.168.3.5 ほか）があり、run 4 の warmUp 窓（16:45:30 頃〜16:47:00 頃）と重なる。ただし ERR_NETWORK_CHANGED の注記は『可能性』で、厳密な因果は計装していない（推測）。直さず、TASK-578 の比較材料として件数と時刻をここに残す: warmUp 超過は5回中1回（run 4、2件、16:47 頃）。同じ2件は1・3・5回目では通っている。
.mll-sidebar の不出現は今回は再現していない。

補足（統括からの連絡）: 2回目（16:35〜16:40）は TASK-576 担当の kill -INT と TASK-579 担当のフルテスト約2分と重なっており、負荷・SIGINT のノイズを含む。この回は受け入れ条件1の3回に数えない。saveSearch の30s超過は、正常時 21.6s で上限に余裕が無い spec の構造が原因なので、分割の直しは有効なまま（ノイズは悪化要因）。受け入れ条件1の3回は、ノイズ後に流した3〜5回目（16:41〜16:52）で、138 passed / 136 passed+warmUp超過2件 / 138 passed。
<!-- SECTION:NOTES:END -->
