---
id: TASK-552
title: '負荷のある smoke で、audio の再生位置が 0:01 付近から数秒〜十数秒進まないことがある'
status: To Do
assignee: []
created_date: '2026-12-05 01:06'
updated_date: '2026-12-05 14:46'
labels: []
dependencies: []
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-546 の調査で観測した。フィクスチャの合成無音 WAV（server/src/adapters/fixture/media.ts の synthesizeSilentWav）を再生すると、並列 worker やほかのプロセスの負荷（load avg 3〜8）があるとき、再生位置が 0:01 付近で数秒〜十数秒進まないことがある。そのあいだ audio 要素は readyState=4・paused=false・buffered 済みで、waiting や stalled も出ない。配信は速い（4.2MB を 43ms）。負荷が低いとき（load avg 約1、workers=1）は実時間で進む。--mute-audio の有無は関係なかった（最初に取った「WSLg の音声シンクが原因」という見立ては取り下げた）。

TASK-546 では、A-B のテストをシークキーで位置を進める形に変えて、再生クロックに頼らないようにした。再生が進むのを待つほかの smoke（focusMode.smoke.spec.ts の seek など）も同じ揺れを受けうる。原因の切り分け（Chromium の音声クロックか、アプリの再生制御か）が済んだらタスクにする。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 負荷のある条件（並列 worker や CPU 負荷）で再生位置が止まる現象を再現する手順と再現率が実装メモにある
- [ ] #2 止まっている間の audio 要素・アプリの再生制御（store の位置、エンジンの状態）を計装し、止まっている層（Chromium の音声クロックか、アプリの再生制御か）を証拠付きで特定している
- [ ] #3 陰性・陽性の対照で計装が効いていることを確かめている
- [ ] #4 再生クロックの進みを待つ smoke を全件洗い出し、揺れを受けうるかを一覧にしている
- [ ] #5 原因に応じた対応方針（アプリ修正・テストの書き換え・環境設定）を統括と合意し、実施した結果、洗い出した smoke を --repeat-each で回して全件通る
<!-- AC:END -->
