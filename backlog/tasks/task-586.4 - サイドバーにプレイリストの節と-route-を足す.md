---
id: TASK-586.4
title: サイドバーにプレイリストの節と route を足す
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 13:51'
labels:
  - client
  - library
dependencies: []
parent_task_id: TASK-586
ordinal: 770000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階3。サイドバーの組み立てを widgets へ移し、「プレイリスト」の節を足す。＋ で作る、編集の状態で並べ替え・名前変更・削除（元に戻す）。/playlist/<id> の route と補正。モックが正。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 サイドバーに「プレイリスト」の節が出て、＋ で作れる
- [x] #2 編集の状態で並べ替え・名前変更・削除ができ、削除はトーストで元に戻せる
- [x] #3 /playlist/<id> へ移れて、空のプレイリストの画面が出る。無い ID は補正される
- [x] #4 モックとのスクショの比較が済んでいる
- [x] #5 pnpm check && pnpm test と pnpm test:smoke が通る
- [x] #6 見出しを押すとライブラリ・プレイリストの節がそれぞれ畳め、端末に覚える
- [x] #7 ピン留め・非表示が右クリックで切り替わり、非表示の行のポップオーバーから開く・表示に戻すができる
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
実装: widgets/sidebar に SidebarSection・SidebarEditRow・useSidebarReorder・SidebarRowContextMenu・SidebarNameInput を移して一般化（widgets は features を import できないため、節の並べ替えは app/ui/AppSidebar）。features/playlist に節・非表示ポップオーバー・画面・usePlaylistEditor、entities/playlist に api・query・塊の分け方。畳む状態は shared/model/sidebarCollapsedAtom。未実施（586.5 以降）: ドラッグ中の畳んだ節の自動開き、再生・キュー、パレット、子のメニュー。check・test・smoke 163 件が通る。

レビュー対応: 節の部品と畳む状態を shared/ui/sidebar へ集め widgets/sidebar を廃止（組み立ては app/ui/AppSidebar）。畳む状態は検証つきストレージ+getOnInit。並べ替えの400は固定文言のトースト。ADR-0053・requirements-v4・design-system を実装に合わせた。右クリック中の行に data-menu-open の地を付けた。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
サイドバーを共通の節の部品に載せ替え、プレイリストの節（作成・並べ替え・名前変更・削除と取り消し・ピン留め・非表示と一覧）と /playlist/<id> の route・補正・見出しを足した。モックの各場面と比較済み。
<!-- SECTION:FINAL_SUMMARY:END -->
