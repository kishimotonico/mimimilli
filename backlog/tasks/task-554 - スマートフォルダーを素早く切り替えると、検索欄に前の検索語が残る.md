---
id: TASK-554
title: スマートフォルダーを素早く切り替えると、検索欄に前の検索語が残る
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 17:38'
updated_date: '2026-12-05 19:41'
labels:
  - ui
dependencies: []
priority: medium
ordinal: 705000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の smoke で library.smoke.spec.ts:191「スマートフォルダーを切り替えるとチップと検索語が消える」が落ちた。fill から 180ms でフォルダーをクリックし、URL は /library/by-cv（q 無し）になったのに、検索欄の値は前の語のまま残った。見立て（未確認）: client/src/app/ui/TopBar.tsx:65 の draft は searchQuery（nav.view.q）が変わったときだけ effect で追従し、setSearchQuery は useLibraryNavigation.ts:136 で startTransition の中で走る。遅いと q の transition が commit される前に次の遷移が来て、view.q が空のまま変わらず effect が走らない。ローカルでは再現していない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 計装か遅延の注入で、検索語が残る順序を再現し、原因が証拠付きで実装メモにある
- [x] #2 フォルダー・分類軸を切り替えたとき、検索欄が遷移先の検索語（無ければ空）に必ずそろう
- [x] #3 library.smoke.spec.ts の該当テストを --repeat-each で回して毎回通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
原因（再現済み）: TopBar の draft は searchQuery(nav.view.q) が変わったときの effect でしか追従しない。入力の q 書き込みは startTransition 内で、描画が間に合わないうちに次の遷移（フォルダー切替で q=''）が来ると、React が未コミットの transition を捨てて view.q が '' → '' のままになり effect が走らない。再現: 一時計装(TopBar の render/effect ログ)＋ TopBar 兄弟に 10ms×40 の busy 描画を入れ、input を fill して50ms後に CV別をクリック。陽性: 最終 input='霧島'・URL=/library/by-cv、effect ログは一度も出ない（render は q=霧島→q='' の順で draft=霧島 のまま）。陰性対照: busy 無し(50ms)は effect q=霧島→effect q='' が出て input=''、busy 有りでクリックを2500ms遅らせても input=''。

実装: TopBar の draft と effect を廃止。表示は libraryRouteAtom の q を useSyncExternalStore(store.sub/get)で同期に読む。ローカル state は IME 変換中文字列のみ。陽性条件の遅延注入で遷移後 input='' を確認。IME は CDP 合成のみで観測(変換中 q=null、確定で書込)。

レビュー（Codex 2回目 P2）: IME の変換中に戻る/進むで検索語の違う一覧へ移ると、変換中の文字列が表示に残り、確定時に移動先の q へ書かれる。対応なしと判断。検索欄は画面共通で、利用者が打った文字を確定時点の一覧で検索するのは入力の意図に沿う。変換中の値を外から捨てると IME の変換そのものを壊す（DOM の値は IME が持っている）。旧実装でも compositionend は DOM の値を書いており挙動は同等。変換の無効化を追う状態を足す複雑さに見合わない。
<!-- SECTION:NOTES:END -->
