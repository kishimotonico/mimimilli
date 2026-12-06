---
id: TASK-571
title: TooltipHost の開閉で、マウント中の全 HostedTooltip を描き直さないよう購読を狭くする
status: To Do
assignee: []
created_date: '2026-12-06 12:20'
labels:
  - client
  - refactor
dependencies: []
priority: low
ordinal: 723000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-567 の AC#7 の実測で、ツールチップ1件の開閉あたりの React のコミットが 8ms を超えた（dev ビルド・StrictMode なし・Profiler で TooltipHost の外側を測定。最小タイル（72px）の作品グリッド＋エラー行（HostedTooltip 57件マウント）で、開く・閉じるそれぞれ2コミットが 6.6〜10.0ms、StrictMode ありでは 12〜17ms。マウント数が少ない画面では 0.1ms 前後）。TooltipHost の context の値が api ごとに変わり、HostedTooltip 全件（呼び出し116か所）が開閉で描き直されるのが原因と見ている（shared/ui/tooltip/TooltipHost.tsx:45、WithTooltip.tsx:100-160）。設計案: host は安定した { getApi, subscribe, isTabNavigation } を context に置き、各トリガーは useSyncExternalStore で api.open && api.triggerValue === value の真偽だけを購読する。トリガーの props は getApi().getTriggerProps({ value }) をイベント時に引く形にし、外側の Tooltip.RootProvider は外す（表示中の1件の内側の RootProvider は残す）。非表示のトリガーで getTriggerProps の data 属性が開閉で変わるかを最初に確かめる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 開閉1回あたりの HostedTooltip のコミット時間を、同じ条件（dev ビルド・StrictMode なし・最小タイルの作品グリッドでエラー行・57件マウント）で測って実装メモに残し、1コミット 8ms 以下になる
- [ ] #2 トリガーを持つ要素のツールチップの表示・遅延・Esc・Tab ナビゲーション時の即時表示の挙動が変わらない（既存の tooltip の unit と smoke が通る）
- [ ] #3 pnpm check と pnpm test が通る
<!-- AC:END -->
