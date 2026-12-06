---
id: TASK-568
title: 使われていないコードと、写しの多い実装を削る
status: Done
assignee: []
created_date: '2026-12-06 01:38'
updated_date: '2026-12-06 14:23'
labels:
  - client
  - server
  - cleanup
dependencies: []
priority: low
ordinal: 720000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の「デッドコード・細部」と S7。参照なし: getDefaultPlaylistTrackCount（shared/src/work.ts:405）、useDismissOnOutsideInteraction、LAYER_HOST_PROPS と layerContainer の LAYER_HOST_SELECTOR の分岐、formatDate・formatDateTime（shared/lib/format.ts）、parentDirOf（shared/lib/workspacePath.ts）、audioEngine の onEnded の looping 引数・書くだけの channelSwapEnabled・外から呼ばれない resumeAudioContext と isPlaying、sseTransport の onNamedErrorEvent 分岐と previousOnError の復元・中継だけの SseConnection。テストからだけ参照: useElementWidth、relSegments（テストも一緒に外す）。usePlayerState.ts はフックを持ち使われているので対象外。http.ts はメソッドごとのオーバーロードが約150行の重複で、noContentAsNull: true と onStatus は entities/scan/api.ts の1か所ずつだけ。CSS は tooltip.css:20,46,65 の font-size px 直書き（sidebar.css は design-system.md の例外）と、エラー文の text-[var(--r-coral)] が6ファイル7か所（SettingsModal・TagPrefixSettings・RegisterWorkDialog×2・RootConfigurationScreen・WorkBulkTagDialog）。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 上に挙げた未使用の関数・定数・分岐と、それだけを検査するテストが無くなる
- [x] #2 http.ts のリクエスト関数が1本の実装にまとまり、204 を許す取得は別の関数になる
- [x] #3 tooltip.css の文字サイズが design-system.md のトークンに丸められる
- [x] #4 エラー文の色が --state-danger にそろい、--r-coral をエラー表示に使う箇所が無くなる
- [x] #5 pnpm check と pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
フォーカスモードのエラー表示（暗い地）だけは --r-coral のまま。--state-danger では暗い地で読みにくいため。design-system.md に1行。コントラストは数値で測っていない
<!-- SECTION:NOTES:END -->
