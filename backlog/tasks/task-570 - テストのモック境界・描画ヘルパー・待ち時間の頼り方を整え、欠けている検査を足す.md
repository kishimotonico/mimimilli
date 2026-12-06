---
id: TASK-570
title: テストのモック境界・描画ヘルパー・待ち時間の頼り方を整え、欠けている検査を足す
status: Done
assignee: []
created_date: '2026-12-06 01:38'
updated_date: '2026-12-06 14:23'
labels:
  - test
dependencies: []
priority: medium
ordinal: 722000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の T4・T5・T8・T9・T10・T12。entities の api を差し替えるテスト（WorkBulkTagDialog.test.tsx の vi.mock、UnregisteredTab.test.tsx・useWorkPlayHistoryClear.test.tsx・scanModal.test.ts:1372,1388・workMutations.test.tsx の spyOn）が HANDOFF.md の「fetch 境界でモックする」約束から外れ、関数の置き場所にテストが結びついている。WorkPage.test.tsx は子8モジュールを vi.mock し WorkPlayButton.test.tsx と同じケースを持つ（WorkBulkUnregisterFlow.test.tsx・workPageInlineEdit.test.tsx も深い vi.mock）。固定の待ち時間のあとに否定を検査する箇所が smoke（workContextMenu.smoke.spec.ts:248-262 の1500ms、tooltip.smoke.spec.ts:48,55、unregisteredDlsite.smoke.spec.ts:139）と unit（約20か所）にある。testDirectory.test.ts が入れ子の bun test を3回起動し、smokeLock.test.ts・smokeProcessSupport.test.ts が unit スイートで子プロセスを起動する。描画用の共通ヘルパーがなく new QueryClient( が66ファイル。buildDefaultTracks・findCoverImage（server/src/adapters/real/scanAudio.ts）の自然順・サブフォルダー選択・cover 優先のテストがない。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 client の unit で entities の api モジュールを vi.mock・vi.spyOn で差し替える箇所が無く、HANDOFF.md の約束が spyOn も含む書き方になる
- [x] #2 WorkPage まわりのテストが子コンポーネント・フックを vi.mock せず、WorkPlayButton と重なるケースが無い
- [x] #3 smoke の遅延は手動で解放する promise で止め、固定の待ち時間のあとに否定を検査する箇所が smoke と unit から無くなる
- [x] #4 client/tests/helpers に Provider をそろえる描画ヘルパーがあり、QueryClient の既定値がそこに集まっている
- [x] #5 buildDefaultTracks と findCoverImage の小さな real テストがあり、2 と 10 の自然順・直下優先・サブフォルダーの選び方・cover の優先を検査する
- [x] #6 子プロセスを起動するテスト基盤の自己テストは、client は通常の pnpm test から外れ、server は入れ子の bun test の起動が2回（preload 無しの失敗と --parallel の後始末。cwd が違うため1本にできない）に絞られる
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-561 の統合後: new QueryClient( は 70 ファイル。移動したモジュールへの vi.mock は文字列形式と import() 形式が混在（widgets/work-detail・features/work-page は文字列のまま）。揃えるならここで

settle（tests/helpers/settle.ts）は happy-dom の rAF を数フレーム待つ出尽くし用。否定の検査の前には肯定の錨（リクエストの到着・応答・表示）を置く。錨が作れない『何も起きない』検査（先頭で ArrowUp が動かない等）だけ settle のみ。vi.mock の文字列形式は、フックの部分スタブを返して import 形式では型が通らない箇所に残る。WorkBulkUnregisterFlow.test は一覧・選択・フォーカス移動の差し替えが検査の前提なので子の vi.mock を残す
<!-- SECTION:NOTES:END -->
