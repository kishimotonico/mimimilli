---
id: TASK-541
title: 音量とグリッドサイズのスライダーを Ark のスライダーに置き換える
status: Done
assignee: []
created_date: '2026-11-27 13:58'
updated_date: '2026-12-03 07:37'
labels:
  - ui
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
同じ「音量」が4か所でネイティブ `<input type="range">` のまま、色・太さ・数値表示がばらばら（`accent-white`、`accent-[var(--ink-2)]`、`.mle-popup__volrange`、`.mle-bar1__volpop`）。キー操作の刻みもブラウザ依存。Ark のスライダーに置き換えて、見た目と操作をそろえる。

対象（`type="range"` は5か所）: `BarVolumePopover`（ポップオーバーの中）、`PlayerTransportControls`、`PopupContent`、`NowPlayingImmersiveMiniControls`、`LibraryGridControls`（グリッドサイズ。step=8、`disabled`）。
対象外: シークバー3面と AB ハンドル。自作の `role="slider"` のまま維持する（Ark のスライダーにはホバー位置を返す口が無く、時刻表示と AB ハンドルは自作のまま残るため、置き換えの利益が小さい）。

見た目（2026-12-03 にモックで合意。シークバーに揃える案）:
- トラック 4px・`--paper-3`、塗り `--acc`、サムは 11px の白丸に `--acc` のリング。ホバーでサム 13px、ドラッグ中は `--acc-soft` のハロー。フォーカスはサムの `:focus-visible` に `--focus-ring`
- 掴める領域はトラックより高く取る（Control の高さ 18px 程度）
- 没入モードだけ白系（トラック white/30、塗りとサムは白）。`NowPlayingScrub` の没入時と同じ流儀。没入側の親から CSS 変数で差し替え、コンポーネントは共通
- 数値表示は今ある4か所だけ（バーのポップオーバー、ミニプレイヤーのポップアップ、トランスポート、グリッドサイズ）。没入は数値なし。range に付いていた `title` は外す
- disabled は `data-disabled` で薄く（opacity 0.45）、カーソルは not-allowed
- `shell/base.css` の `input[type=range]:focus-visible` のようなネイティブ向けルールは Thumb に効かないので、サム用に置き換える

実装方針:
- スライダーにフォーカスしているときの Space は、グローバルの再生・一時停止のまま（`useGlobalShortcuts.ts` の方針）。Ark の Thumb は `role="slider"` の要素になるので、`SHORTCUT_EXEMPT_SELECTOR`・`SLIDER_SELECTOR`・`usePopupDrag` の除外が置き換え後も同じ挙動になるように直す
- キーの刻みは今の値を保つ（音量 1／10、グリッドサイズ step=8）
- 音量・グリッドサイズの変更で親（App・一覧）を再レンダリングしない（`appRootSubscriptions.test` を保つ）
- `fireEvent.change` を使う unit（PopupContent.test、barContent.test）はキー・ポインター操作に置き換える
- `BarVolumePopover` では、ポップオーバーを開いたとき初期フォーカスがサム、Esc で閉じる（スライダーは Esc を奪わない）。ドラッグ中にポインターがポップオーバーの外へ出て離しても閉じない
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 音量4か所とグリッドサイズが Ark の Slider になり、client/src から `type="range"` が無くなる。シークバー3面と AB ハンドルは自作のまま
- [x] #2 キー操作: 音量は矢印で1、Shift＋矢印／PageUp・PageDown で10、Home／End で0／100。グリッドサイズは8刻み。無効のときは操作できない
- [x] #3 スライダーにフォーカスがあっても Space は再生・一時停止になり、ミニプレイヤーのポップアップはスライダー上のドラッグで動かない
- [x] #4 バーの音量ポップオーバーは、開くとサムにフォーカスが入り、Esc で閉じ、ドラッグ中にポインターが外へ出て離しても閉じない
- [x] #5 音量・グリッドサイズの変更で App・一覧が再レンダーしない（appRootSubscriptions.test が通る）。`fireEvent.change` を使っていた unit はキー・ポインター操作に置き換わっている
- [x] #6 ADR-0043 にスライダーの扱い（シークバーを対象外にした理由を含む）、docs/design-system.md に見た目を書く。pnpm check && pnpm test と pnpm test:smoke が通る
- [x] #7 見た目が説明の合意どおり（4px トラック・アクセント塗り・白丸サム、ホバー・ドラッグ・フォーカス・無効の状態、没入モードは白系、数値表示は今ある4か所だけ）で、5か所すべて同じ部品から出る
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
音量4か所とグリッドサイズのネイティブ range を shared/ui/Slider（Ark Slider）に置き換え、見た目をシークバーに合わせた（没入は白系、数値表示は今ある4か所）。Zag の largeStep の倍数丸めと横向きの↑↓の取りこぼしは部品内のキー処理で、外で離したドラッグの click は Root のポインター捕捉で直した。Opus の副作用レビューと Fable の最終レビュー（再レビュー含む）を通し、TASK-542 との試しマージ後の木で pnpm check && pnpm test と pnpm test:smoke（ERR_NETWORK_CHANGED 注記付きの失敗のみ再実行で通過）を確認。master へ 80756bb3 でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
