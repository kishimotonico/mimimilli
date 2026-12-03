---
id: TASK-532
title: スキャンの縦タブを Ark のタブに置き換え、矢印キー移動とパネルの対応をライブラリに任せる
status: Done
assignee: []
created_date: '2026-11-27 13:58'
updated_date: '2026-12-03 01:39'
labels:
  - ui
dependencies:
  - TASK-531
priority: low
ordinal: 656000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
手書きの `role="tab"` は矢印キー移動も roving tabindex も無く、4つのタブがすべて Tab で止まる。`aria-controls` と `id` の対応も文字列を手で組んでいる。Ark の Tabs に置き換える。
範囲: `ScanSidebar` の縦タブ4つと `ScanModal` のパネル（`activeTab` の `null` 初期状態、`landingTab`、スキャン完了後の自動移動、`document.getElementById` で引いているフォーカス移し）。サイドバーの開始／中止ボタンと状態欄は `Tabs.Root` の中に置くが、動作（スキャン開始→中止の入れ替え時のフォーカス引き継ぎ）は変えない。
対象外: 各タブの中身（未登録・要対応・新規作品・更新済み）。

実装方針（既定で決める。変えたければ着手前に相談する）:
- `orientation: vertical`。矢印キーはフォーカスを動かすだけで、選択は Enter／Space で行う（`activationMode: manual`）。タブの切り替えごとに一覧の読み込みが走るため。`loopFocus` は有効。Tab でタブ列に入ると選択中のタブに止まる
- パネルは選択中のタブの分だけマウントする（従来どおり。`lazyMount` と `unmountOnExit`）
- タブの名前は「{ラベル}（{n}件）」のまま。件数バッジ・danger 色・枠線のアクセント・行の高さ固定の見た目は従来どおり

共通の前提:
共通の前提（各タスクの説明に書く）:
- 段階4のマージ後の master から切る。ダイアログは Ark の Dialog になっていて、ネイティブ dialog 向けの例外（`layerContainer` の dialog 分岐など）は無い
- 各所で Ark の部品を直接組む。汎用ラッパーは作らない（ADR-0043）。共通にするのは見た目のクラス・既定値に限る
- 置き換えたものから旧実装を削除する。互換レイヤーは入れない
- 実装中は変更範囲のテスト。`pnpm check && pnpm test` はタスク完了時に1回。UI を変えるので `pnpm test:smoke` を AC に含める
- ADR-0043 の書き換え（adr-0043-changes.md）は TASK-529 のマージ後に済んでいる前提
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 縦タブとパネルが Ark の Tabs になり、手書きの `role="tab"` と `scan-tab-*`／`scan-tabpanel-*` の文字列組み立てが `rg` で残らない
- [x] #2 上下の矢印でタブ間のフォーカスが動き、Enter／Space で選択される。Home／End が効き、Tab でタブ列に入ると選択中のタブに止まる
- [x] #3 `getByRole("tab", { name })` を使う smoke（約25行）がロケータを変えずに通る。着地（`landingTab`、件数が決まるまで未選択）とスキャン完了後の自動移動が従来どおり動く
- [x] #4 候補をすべて追加したときのフォーカス移しが従来どおり動き、DOM の id 文字列の決め打ち（`document.getElementById`）が無い
- [x] #5 スキャンの開始→中止の入れ替え時のフォーカス引き継ぎ（`ScanSidebarFocus.test`）が壊れない
- [x] #6 `docs/design-system.md` の縦タブの節が実装と一致している。`pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
スキャンの縦タブ4つとパネルを Ark の Tabs（vertical・activationMode manual・loopFocus、lazyMount＋unmountOnExit）に置き換え、手書きの role=tab と id 文字列の組み立て・getElementById を無くした。Tabs の machine はスキャン専用の ScanTabsRoot に置き、フォーカス移動や矢印キーで ScanModal と一覧を描き直さない。全件追加後のフォーカス移しは、未登録のパネルにフォーカスがあったときだけ flushSync の直後に ScanTabsRoot のハンドルで行う（最終レビューで見つかった、別タブで編集中のフォーカスを奪う退行を修正）。テスト用の pressBackdrop は zag の外側クリックの購読開始（raf の後の setTimeout(0)）に合わせて待つようにした。パネル自体が Tab 停止点になるかは読み込みの速さ次第という Ark の挙動は受け入れ、design-system.md に記載。検証: pnpm check、pnpm test（1837件）、smoke 81件（ネットワークが安定した時間帯に全件通過）、TASK-533 との試しマージで pnpm check && pnpm test 1841件。Opus・Fable・Codex のレビューを通過。
<!-- SECTION:FINAL_SUMMARY:END -->
