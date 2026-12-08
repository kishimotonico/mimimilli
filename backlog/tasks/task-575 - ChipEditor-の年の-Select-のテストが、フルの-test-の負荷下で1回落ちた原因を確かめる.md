---
id: TASK-575
title: ChipEditor の年の Select のテストが、フルの test の負荷下で1回落ちた原因を確かめる
status: Done
assignee: []
created_date: '2026-12-08 10:44'
updated_date: '2026-12-08 12:10'
labels:
  - client
  - test
dependencies: []
priority: low
ordinal: 743000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-08、統合ブランチ feat/library-search-bar の 5445fc84 でフルの pnpm test を流したとき、client/tests/unit/chipEditor.test.tsx の「ChipEditor: 日付の選択肢 > 年は Ark の Select で選ぶ。リストを開いても親のポップオーバーは閉じず、選ぶと効く」が1回落ちた。年を選んだあとも、チップが「追加日: 30日以内（値を直す）」のままで、選択が効いていなかった。そのとき、別の worktree で pnpm check が同時に走っていた。同じファイルを単独で2回流すと通り、ほかに重い処理が無い状態で 66c3cb3d のフルの test を流しても通った。負荷で揺れたのか、コードの競合なのかは切り分けていない（同じコミットでは再現を試していない）。ログ: /tmp/claude-1000/s/160860458563/scratchpad/572-fb/test2.log（消えている可能性あり）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 負荷をかけた状態（並列の test や CPU 負荷）で、このテストを繰り返し流して、落ちる頻度が実測されている
- [x] #2 落ちるなら、原因（Select の選択と、チップへの反映のどこで食い違うか）が計装で確かめられ、直っている。落ちないなら、その実測を実装メモに残して閉じている
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
8プロセス並列＋CPU負荷で直す前は8回中7回失敗。計装で、年の選択と routeQuery の更新は効いており、チップの文言の更新を待つ findByRole が既定の1000msで打ち切られていたと確認（あと217〜747msで見つかる）。client/tests/unit/setup.ts で asyncUtilTimeout を4000msにして、同じ負荷で8回中0回。9e6d591f、統合ブランチ feat/library-search-bar に集約。
<!-- SECTION:NOTES:END -->
