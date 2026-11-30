---
id: TASK-531.4
title: ダイアログを閉じたときの戻し先を、開いた元が消えても指定できるようにする
status: To Do
assignee: []
created_date: '2026-11-27 18:34'
updated_date: '2026-11-30 03:55'
labels:
  - ui
dependencies:
  - TASK-531.3
parent_task_id: TASK-531
priority: high
ordinal: 660000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-528（開いた元が消えたときのフォーカス）はここで解消し、満たしたら閉じる。設計: doc-13。
範囲: 共通部品の `resolveReturnTarget()`（開いた時点の要素 → `fallbackFocus` → null）を `finalFocusEl` に渡し、`open` が false になる遷移で同じ先へ同期で移す（§4）。§4 の表のダイアログに `fallbackFocus` を宣言する。backdrop で層だけ閉じたあとのフォーカス（§4）。実現方法（層の閉じる遷移での明示的な移動か、Ark の既定の復帰か）は、実装で層ごとに測って選び、報告に書く。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 閉じたときは、開いた時点の要素（メニューの中ならトリガー）へ、それが消えていれば `fallbackFocus` へ戻る。Esc・閉じるボタン・確定で BODY を経由しない（backdrop の一瞬の BODY はブラウザの既定動作として除く）。メニュー項目から開いた各ダイアログと、開いた元を消した場合で各10回
- [ ] #2 `fallbackFocus` を宣言したダイアログの一覧と、宣言しなかったものの理由が報告にある（§4 の表を確かめた結果）
- [ ] #3 メニュー項目から開いて 0ms で Esc しても BODY に止まらない（作品編集・確認で各10回）。通常の閉じで focusin が増えない
- [ ] #4 入れ子を閉じたとき、下のダイアログの初期フォーカスの先への経由で状態が変わらない
- [ ] #5 ダイアログの中で層を開いたまま backdrop を押して層だけ閉じたとき、フォーカスはダイアログの中に残り（コンボボックスは入力欄、メニューはトリガー、ポップオーバーは開く前の要素）、BODY に残らない。各10回
- [ ] #6 TASK-528 の AC#1〜#3 を満たす。検索の保存の「複製」の約67ms の BODY 経由（今の子タスク案の「追加で測ること」）を測り直し、残るなら原因と、起票するか対応なしかの根拠を報告する
- [ ] #7 `pnpm check && pnpm test` と `pnpm test:smoke` が通る。ADR-0043 のフォーカスの節が実装と一致している
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
追加で確かめること（報告に書く。設計書 doc-13 §11 の S4.3b の行）:
- 孫の入れ子（確認の上の確認がある箇所）と Lightbox の戻し先
- 閉じる遷移での移動（未試作）。AC3
- backdrop で層だけ閉じたときの戻り先（メニュー・ポップオーバー・コンボボックス）。AC5
- `fallbackFocus` を宣言するダイアログの一覧（コード読みの候補）。AC2

2026-11-30 申し送り（TASK-531.3 の実ブラウザ確認から）: 設定ダイアログを開いて閉じたとき、フォーカスが開いた元（設定ボタン）でなく BODY に落ちることがある（reduce の Esc 7/10、通常の Esc 9/10、× 9/10、最初の開閉に出やすい。focusin のログは BODY への focusout だけ）。doc-13 §4 の閉じる遷移での移動で扱う現象と見ている。確認ダイアログの backdrop クリックでフォーカスが BODY に移って戻らない件も同じタスクの候補
<!-- SECTION:NOTES:END -->
