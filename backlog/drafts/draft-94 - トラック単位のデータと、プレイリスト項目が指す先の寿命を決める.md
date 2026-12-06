---
id: DRAFT-94
title: トラック単位のデータと、プレイリスト項目が指す先の寿命を決める
status: Draft
assignee: []
created_date: '2026-12-06 01:39'
labels:
  - server
  - architecture
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
根拠は backlog doc-17（全体レビュー 2026-12-06）。 トラックリスト（作品をまたぐトラック単位の一覧）とプレイリストのデータの前提。
- catalog の tracks に長さの列がない。長さは audio_probe_cache を絶対パスで引き TS の resolveTrackDuration で解決し、既定の構成に属するかも TS の規則にしかない。トラックの長さでのソート・絞り込み・合計・ページングを SQL で表せない。投影時に tracks.duration_sec のような列を持たせ、total_duration_sec と同じ公開規則（スキャンと再生準備）にする案
- トラック ID は (work, 構成, track) の組でしか一意でない。プレイリスト項目が (workId, 構成 ID, trackId) と (workId, file, start) のどちらを指すか。メタの再生成で trackId が変わりうるか
- user DB に置く項目は DB 間外部キーを持たない方針。登録解除・missing・ID の付け直し・トラックの再生成のときに、項目を消すか、残して見えなくするか
- 作品をまたぐキューで、resume・lastPlayed・聴了をどの作品に記録するか
- 再開位置の保存は5秒ごと・一時停止・停止だけで、ページを閉じるときの保存がない。入れるか
- 自動生成トラックの並び（buildDefaultTracks の自然順・サブフォルダー選択）はテストがない（TASK-570 で足す）
<!-- SECTION:DESCRIPTION:END -->
