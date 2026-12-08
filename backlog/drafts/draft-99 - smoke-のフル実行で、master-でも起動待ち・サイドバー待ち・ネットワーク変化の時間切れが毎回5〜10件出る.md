---
id: DRAFT-99
title: smoke のフル実行で、master でも起動待ち・サイドバー待ち・ネットワーク変化の時間切れが毎回5〜10件出る
status: Draft
assignee: []
created_date: '2026-12-07 13:13'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-07、TASK-572 の作業中に計測。master 0ea3c3a6 の pnpm test:smoke 全件1回で 113 passed / 5 failed（warmUp 90s 超過2・.mll-sidebar 20s 不出現1・ERR_NETWORK_CHANGED 1・テスト30s超過1）。作業ブランチ3回も 6・6・9件で同じ種類。落ちるテストは毎回違い（library・needsAttention・identityConflictSingleFile・saveSearch など）、単独で流すと必ず通る。計測時の load average は 3〜13、swap 3GB 使用（同じホストで claude のセッションが十数本常駐）。TASK-518 の d1〜d10（10連続 pass）当時より環境が重い。ログ: /tmp/claude-1000/s/160860458563/scratchpad/smoke-baseline/smoke.log ほか。要件未定の点: 負荷・メモリ圧迫のせいと割り切るか、warmUp 90s を超えるほど遅くなる原因（swap か、ネットワーク変化の検知か）を計測で切り分けるか。
<!-- SECTION:DESCRIPTION:END -->
