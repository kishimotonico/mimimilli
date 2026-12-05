---
id: TASK-546
title: A-B リピートの smoke が、再生の進みを待たずに B を置いて揺れるのを直す
status: Done
assignee:
  - '@claude'
created_date: '2026-12-04 10:42'
updated_date: '2026-12-05 14:14'
labels: []
dependencies: []
priority: medium
ordinal: 684000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
playerDock.smoke.spec.ts の A-B リピートのテストは、A を設定したあと固定で1.2秒待って B を設定する。負荷で再生が進まないと A と B が同じ位置になり、AbRepeatMarks は b > a のときしか区間を描かないので、印は2つ出るのに区間が0件で落ちる（TASK-545 の最終確認で1回発生）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A を設定したあと、固定時間ではなく再生位置が A より進んだことを待ってから B を設定する
- [x] #2 playerDock.smoke.spec.ts を続けて数回流して、A-B のテストが毎回通る
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. A を設定したあと、ポップアップに出る再生位置が A より進むのを待ってから B を設定する
2. playerDock.smoke.spec.ts を続けて数回流す
3. 同じ担当が dialogFocus.smoke.spec.ts:43（保護タグを外したあとのフォーカス）の揺れを再現して原因を特定する。修正はせず、起票するかは統括が判断する
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
固定待ちを再生位置の観測に変えても、4 worker 並列の smoke では再生位置が 0:01 付近から数秒〜十数秒進まず、5 秒の poll が落ちた（timeout 20 秒でも repeat 8 で 6/8 落ちた）。フィクスチャの音声は合成の無音 WAV（8kHz/8bit、Range 対応、4.2MB を 43ms で返す）で、配信は遅くない。止まっている間も audio 要素は readyState=4・paused=false・buffered 済みで、waiting/stalled も出ない。当初は WSLg の音声シンクが原因と推測し --mute-audio を試したが、mute の有無で結果が変わらず（workers=1 では mute なしでも 6/6 通過、約6秒）、推測は誤りだった。再生クロックは約1.5秒以降に大きく遅れることがあり、他プロセスの負荷や並列 worker で起きる。原因の切り分けは未了。対応として、A を設定したあとメニューを閉じ、ポップアップのシークで ArrowRight を押して位置を進め、時刻表示が A より大きくなるのを待ってから B を置く形にし、再生クロックに依存しないようにした。playerDock を --repeat-each=8（4 worker）で全件通過。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A を設定したあと、A のチェック印を待って時刻を読み、シークにフォーカスして ArrowRight で進め、aria-valuenow が A より進んだのを確かめてから B を置く形にした。再生クロックに依存しない。playerDock.smoke.spec.ts を --repeat-each=4 で 12/12 通過（3回）。Fable のレビュー指摘（A 設定の待ち・パース失敗・フォーカス確認・ロケータ）を反映。
<!-- SECTION:FINAL_SUMMARY:END -->
