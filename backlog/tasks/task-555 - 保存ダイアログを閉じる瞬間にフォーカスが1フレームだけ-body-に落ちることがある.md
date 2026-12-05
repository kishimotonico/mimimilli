---
id: TASK-555
title: 保存ダイアログを閉じる瞬間にフォーカスが1フレームだけ body に落ちることがある
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 17:38'
updated_date: '2026-12-05 22:47'
labels:
  - ui
dependencies: []
priority: medium
ordinal: 706000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の smoke で saveSearch.smoke.spec.ts:157 が、最後の集計 expect(await bodyFrames()).toBe(0) で 1 になり落ちた（どのラウンドかは trace から特定できず）。見立て（未確認）: ダイアログが閉じてから戻り先へフォーカスが移るまでに rAF が1回挟まる（client/src/shared/ui/dialog/DialogLayer.tsx:88 の finalFocusEl）。負荷が高いと起きやすい。ローカルでは再現していない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 閉じる瞬間に1フレームだけ body を経由する件は直さないと決め、理由（inert のフォーカス補正と Ark の setTimeout(0) の復帰の間で、高負荷のときだけ起き、見える表示・操作に影響しない）を実装メモに残している
- [x] #2 戻り先が :disabled のときは fallbackFocus へ戻り、body に落ちない。DialogLayer の戻り先の判定と keepFocus の判定は1つの関数を使う
- [x] #3 DialogLayer の content の inert は master のまま残し、ADR・design-system.md は変えない
- [x] #4 saveSearch.smoke.spec.ts は body の見張りを保存中に限り、閉じたあとは戻り先にフォーカスがあることを断言する。該当テストを --repeat-each=10 で回して毎回通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
原因: 退出開始で content に inert が付き、次の描画の focus fixup で body へ blur される。Ark の focus-trap の戻し先 focus は setTimeout(0) なので、負荷で描画が先に来ると1フレーム body になる（CPU 4x/8x で再現、1x は0）。
決定: この1フレームは直さない。利用者に見えず、操作にも効かない。アプリ側で消す案を3つ試した（退出開始で同期 focus／inert を外して Ark に一本化／退出中のキーとクリックを捕捉）が、どれも focus-trap が focusin を握りつぶす・退出中に再操作できる等の副作用があり、inert 1行より穴が多かった。
直すのは、戻り先が :disabled のとき（保存中に無効になったボタンなど）に body へ落ちる既存の穴だけ。

smoke の見張りは、role=dialog の content に inert が付いていない間だけ body を数える（保存中から閉じはじめるまで）。MotionPopover・FocusMode の戻り先に :disabled の判定は足さない。開いている間に戻り先が disabled になる経路は見つからず、ADR-0043 で処理中の操作要素は disabled でなく aria-disabled にすると決めているため。
<!-- SECTION:NOTES:END -->
