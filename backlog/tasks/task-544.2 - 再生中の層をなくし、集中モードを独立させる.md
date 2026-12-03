---
id: TASK-544.2
title: 再生中の層をなくし、集中モードを独立させる
status: Done
assignee: []
created_date: '2026-12-03 15:47'
updated_date: '2026-12-03 17:14'
labels:
  - ui
dependencies: []
parent_task_id: TASK-544
priority: high
ordinal: 671000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
再生中の層の通常モード（NowPlayingView の2カラム）をなくし、今の没入モードを「集中モード」として、どの画面にも重なる独立した層にする。あわせてバー・ポップアップ・トップバーから作品ページへ移れるようにし、A-B リピートと左右の入れ替えをポップアップのメニューへ移す。資料はメイン作業ツリーの tmp/redesign-work-page/（gitignore 下で worktree には無い）。モックの状態は mock.html のハッシュ名で示す。

対象: client/src/features/player/ui/{PlayerDock,BarContent,PopupContent,NowPlayingLayer,NowPlayingView,NowPlayingImmersive,NowPlayingImmersiveMiniControls,NowPlayingTags,NowPlayingTrackList,PlayerTransportControls}.tsx と ABRepeatBar、app/ui/NowPlayingLayerHost.tsx、entities/navigation/model/appRoute.ts・appRouteStore.ts（`AppRoute.layer`・openNowPlayingLayerAtom）、features/player/model/playerPresentationAtoms.ts（nowPlayingViewModeAtom）、app/ui/TopBar.tsx の再生中表示、WorkDetail の「再生画面へ」ボタン（このタスクで WorkDetail に触るのはこの1箇所だけ）。棚卸しは inventory-code.md の §1・§2。

仕様（モック: #bar・#popup・#opts・#focus、スクリーンショット mock-shots-v3/popup.png、mock-shots-v2/31-popup.png・32-opts.png・33-focus.png）:
- バー: 作品名リンク（作品ページへ）、⌃「ポップアップ」、⤢「集中モード」、×「再生を終える」
- ポップアップ: ヘッダー左に ↗「作品ページ」、右に ⌄「バー」・⤢「集中モード」。× と「再生中の作品を表示」は無くす。作品名リンクも作品ページへ。操作行の左端に「再生オプション」メニュー（見出し「A-B リピート」、A を設定 / B を設定 / 解除、区切り、左右を入れ替え）。A-B か入れ替えが有効なあいだはボタンが点灯し、シークに A・B の印と区間が出る
- 集中モード: 入口はバーとポップアップの ⤢。出口は ⤡「集中モードを出る」・Esc・戻る。Esc は集中モードだけを閉じ、下の画面（右ペインなど）には効かない。カバー全面・環境光・無操作でのフェード・クリックで再生/停止・ミニコントロールは今の没入のまま
- トップバーの再生中表示を押すと、再生中の作品ページへ移る
- 層とともに「この作品の詳細を見る」、層の右上の閉じる、層の中のタグ・トラック一覧はなくなる。使われなくなる localStorage キーの移行処理は入れない
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 再生中の層の通常モードと層の履歴状態（AppRoute.layer の nowPlaying）、関連部品がコードから無くなり、作品詳細の「再生画面へ」も無い
- [x] #2 バーが #bar のとおり、作品名リンク（作品ページへ）・⌃「ポップアップ」・⤢「集中モード」・×「再生を終える」を持つ
- [x] #3 ポップアップが #popup のとおり、ヘッダー左に ↗「作品ページ」、右に ⌄「バー」・⤢「集中モード」を持ち、× と「再生中の作品を表示」が無い。↗ と作品名リンクはどちらも再生中の作品ページへ移る
- [x] #4 「再生オプション」メニュー（#opts）で A を設定 / B を設定 / 解除 と左右の入れ替えができ、有効なあいだはボタンが点灯し、シークに A・B の印と区間が出る
- [x] #5 集中モードはバー・ポップアップの ⤢ からどの画面の上にも開き、⤡・Esc・戻るで閉じて元の画面に戻る。Esc は集中モードだけを閉じ、集中モード内でメニューを開いているときの Esc はメニューだけを閉じる
- [x] #6 トップバーの再生中表示を押すと再生中の作品ページへ移る
- [x] #7 関連する unit と smoke が新しい構成に合わせて直っていて、pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
集中モードは AppRoute.layer={kind:"focus"}（履歴エントリー状態）で持ち、閉じるは既存の closeLayerAtom。シェルとバー/ポップアップの inert は AppShell に集約し、バー/ポップアップは集中モード中も描画したまま下に隠す。設計表: scratchpad/TASK-544.2/design.md
<!-- SECTION:NOTES:END -->
