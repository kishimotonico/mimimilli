---
id: TASK-552
title: 'smoke で audio の再生位置が 0:01 付近から数秒〜十数秒進まないことがある'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 01:06'
updated_date: '2026-12-05 15:29'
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
- [x] #1 負荷のある条件（並列 worker や CPU 負荷）で再生位置が止まる現象を再現する手順と再現率が実装メモにある
- [x] #2 止まっている間の audio 要素・アプリの再生制御（store の位置、エンジンの状態）を計装し、止まっている層（Chromium の音声クロックか、アプリの再生制御か）を証拠付きで特定している
- [x] #3 陰性・陽性の対照で計装が効いていることを確かめている
- [x] #4 再生クロックの進みを待つ smoke を全件洗い出し、揺れを受けうるかを一覧にしている
- [x] #5 原因に応じた対応方針（アプリ修正・テストの書き換え・環境設定）を統括と合意し、実施した結果、洗い出した smoke を --repeat-each で回して全件通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
フェーズ1調査結果(2026-12-05)
- 結論: 止まっている層は Chromium の音声出力クロック。アプリ側(store/エンジン/timeupdate購読)は audio.currentTime に忠実に追従し、止まっていない。rAFは動き続ける。
- 計装: audio/AudioContext をラップして200ms間隔で currentTime・paused・readyState・playbackRate・timeupdate数・rAF数・シークバー aria-valuenow(=store)を記録。止まっている間 paused=false/readyState=4/rate=1、ct と store は同値で固定、timeupdate も増えない。AudioContextはアプリが未使用(チャンネル入替を使うまで作られない)。
- 再現(既定の Chromium 起動、12秒観測の ct 進み): workers=1/load1〜2 で 0.1〜0.6秒(5/8回が10秒未満、残りも約2秒)、load7〜9 で約2.1秒(4/4)、workers=4/load10〜12 で 0.6〜1.5秒(8/8)。--mute-audio でも同じ(0.06〜0.13秒、3/3)。負荷が低いときも揺れる(当初の「load1なら実時間」は成り立たない)。
- 切り分け: アプリ外の about:blank + blob WAV(8kHz8bit/44.1k16bit/48k16bit)でも初回〜数秒 ct が0のまま進まない。フォーマット依存なし。
- 対策の効果: Chromium 起動フラグ --disable-audio-output を付けると、workers=1/load1 で 4/4、workers=4/load10〜12 でも 8/8 が実時間(約11.8秒進む)。about:blank でも 3/3 が約0.5秒で動き出す。
- 陰性対照: --disable-audio-output では止まらない(上記)。陽性対照: 計装は ct・store・tu の変化を拾っており(例 tuTotal 45)、既定では固定を検出。
- smoke の再生クロック待ち: playerDock.smoke.spec.ts:85-88 (ArrowRightでシーク後 aria-valuenow>pointA+1。TASK-546でシークキー化、揺れない) / focusMode.smoke.spec.ts:191-195 (Space後の一時停止中にArrowRight、揺れない) 。ほかは再生状態(ボタン名)や playbackバー表示のみで時刻の進みは待たない。waitForTimeout は tooltip:48,55 (700ms、時刻と無関係)、unregisteredDlsite:139 のみ。
- 上記2件を workers=4・load7前後で各6回: 12/12通過(別の1回目は8件が1〜2msで即失敗、エラー未取得)。
- 計装用の一時specは scratchpad(/tmp/claude-1000/s/061581264243/scratchpad/552/zz552*.ts)に退避。worktreeは clean。

AC#5(2026-12-06): smoke の Chromium 起動引数に --disable-audio-output を追加(client/tests/smoke/browserArgs.ts を config と fixtures の warmUp が共有)。計装 spec を既定起動(設定入り)・workers=4・load 4.7〜6 で8回: 全て実時間(進み11.7〜11.9秒、停止0)。playerDock/focusMode の2件 workers=4 repeat-each=6: 12/12。フル pnpm test:smoke: 120 passed(3.4m、load 5.8→10.9)。pnpm check・fmt 通過。

最終レビュー（Fable）を受けた訂正: 止まっている層について言えるのは「アプリの再生制御ではなく、実音声出力の経路」まで。Playwright の headless は既定で --mute-audio を付けるので、--mute-audio の有無が無関係でも WSLg/OS 側のシンク説は棄却できておらず、Chromium 側か OS シンク側かは未切り分け。「デバイスの立ち上がり」と言える証拠は about:blank の分だけ。負荷が低くても起きるので、負荷との相関は弱い。Windows ネイティブの Chrome で同じ停止が起きるかは未確認。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
再生位置が止まるのは実音声出力の経路（Chromium か WSLg のシンクかは未切り分け）で、アプリの再生制御ではない。smoke の Chromium を --disable-audio-output で起動し（client/tests/smoke/browserArgs.ts）、docs/HANDOFF.md の音声の節を書き換えた。関係 spec 12/12、フル smoke 120 passed。
<!-- SECTION:FINAL_SUMMARY:END -->
