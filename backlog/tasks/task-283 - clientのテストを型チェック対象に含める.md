---
id: TASK-283
title: clientのテストを型チェック対象に含める
status: Done
assignee: []
created_date: '2026-08-09 15:08'
updated_date: '2026-12-03 13:08'
labels: []
dependencies: []
ordinal: 293000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
client/tsconfig.json の include が "src" のみで、client/tests/ 配下が tsc の対象外になっている。pnpm check（tsc）はテストコードの型崩れを一切検出しない。

TASK-212 で型テストを書く際に判明した。テストが型チェックされないため、型レベルの契約を検証するテストをテストディレクトリに置けず、やむを得ず client/src/shared/api/http.type-test.ts（どこからも import されないファイル）を src 配下へ置いて tsc に拾わせている。TASK-268 でデッドコード削除を進めた直後でもあり、未参照ファイルが src に居座るのは望ましくない。

tests/ を include に加えると既存の型エラーが多数出ると報告されている（規模は未計測）。エラーを潰したうえで include へ加え、http.type-test.ts は tests/ 配下へ移すこと。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 client/tests/ が tsc の対象に含まれ、pnpm check がテストコードの型エラーを検出する
- [x] #2 既存の型エラーが解消されている（テストの意図を変えずに直すこと。型エラーを握りつぶす any や ts-ignore を足さない）
- [x] #3 client/src/shared/api/http.type-test.ts が tests/ 配下へ移動し、src に未参照ファイルが残っていない
- [x] #4 pnpm check と pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-10-02点検: tsc --listFilesOnlyでclientのtests・vite.config.ts・playwright.config.tsが0件。tsconfig.node.jsonのreferencesもtsc（-bなし）では辿られない。設定ファイルも型チェック対象に含める。

2026-11-23計測（TASK-516.16）: tests を含めると 536 エラー・86 ファイル。vitest/globals の型未解決が約67、Work のテスト用ファクトリが必須フィールド（coverKind など）に追随していないものが多い。多いファイルは playerController.test.ts 90・useMediaSession.test.ts 75・UnregisteredTab.test.tsx 49・usePlayer.test.ts 32。TASK-516.16 のレビューで、シグネチャ変更に追随していないテスト（文字列を view として渡したまま別の分岐を通って成功）が実際に見つかった。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
client のテストと設定ファイルを tsc の対象にした。tsconfig は base を共通にして、app（tsconfig.json、src、ES2020）・unit（tests/tsconfig.json、ES2024、vitest/globals）・smoke（tests/smoke/tsconfig.json）・node に分け、check はこの4段を通る。エディターでも src はアプリ本体の設定で見る。481件の型エラーは builder・workspacePath・nts を通す形で解消し、any・ts-ignore は使っていない。型合わせの途中で、今の仕様にない値や必須 props の欠けたまま動いていたテストも直した（断言と件数は master と同じ）。http.type-test.ts は tests/unit へ移した。ビルド出力は変わらない（dist 102ファイルの sha256 が一致）。master へ 4566d6f0 でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
