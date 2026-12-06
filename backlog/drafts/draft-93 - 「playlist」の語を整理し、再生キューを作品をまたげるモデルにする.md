---
id: DRAFT-93
title: 「playlist」の語を整理し、再生キューを作品をまたげるモデルにする
status: Draft
assignee: []
created_date: '2026-12-06 01:39'
labels:
  - player
  - architecture
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
根拠は backlog doc-17（全体レビュー 2026-12-06）。 DRAFT-81（プレイリストとサイドバーの節）の前提になる設計。
- 語: 作品内のトラック構成が Playlist と呼ばれている（shared の Playlist・ResolvedPlaylist・Work.playlists・defaultPlaylistId、catalog の playlists 表、resume_playlist_id、PlaybackItem.playlistId、LoadedTrack.playlistId）。新しいプレイリスト機能と衝突するので、どちらを改名するか先に決める。既定の構成の選び方が client 4か所（usePlayWork.ts:37-39、useResumePersistence.ts:92-94、useWorkPlayback.ts:40、scanRegister.ts:121）で手書きされ、shared の selectDefaultPlaylist（ID 不一致で null）と意味がずれているので、改名と一緒に1つへ寄せる
- キュー: PlaybackItem が source.work を1つ持ち、現在の曲をインデックスで持つ。areTracksEqual は参照比較。キューを「項目 ID・作品 ID・作品内の構成 ID・トラック」の列にし、現在の曲は項目 ID で持つ案。LoadedTrack はトラックごとに workId を持つので土台になる
- 表示: 再生中の作品はプレイ開始時のコピーで、タイトル編集・DLsite 適用・カバー変更がバー・ポップアップ・集中モード・MediaSession に反映されない。プレイヤーは ID だけを持ち、表示は作品のキャッシュから読む案
- 作品ページの再生中の行はインデックスだけで照合し、既定以外の構成から再開すると別の行を強調する。作品・構成・トラックの ID の組で公開する
- 配線: controller（entities）と engine・resume（features）を ref と registerCapabilities でつなぎ、入れ子の dispatch が3か所（useAudioEngineLifecycle.ts:108,112,126）。scanJobStore と同じ React 外のサービス1つにまとめる案
- Bar・Popup・FocusMode が表示名・前後に移れるかの判定を重複して持つ。表示用の selector を1つに
- completionScope queue は作品では使われていない。聴了を作品の境目のイベントにするか
- 再生準備（POST /works/:id/playback-preparation）は作品ごと。作品をまたぐキューでまとめて準備するか遅延するか
<!-- SECTION:DESCRIPTION:END -->
