---
id: TASK-557
title: 再生の終わり・失敗・再試行で再開位置が壊れないようにする
status: To Do
assignee: []
created_date: '2026-12-06 01:36'
labels:
  - player
  - bug
dependencies: []
priority: high
ordinal: 709000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の P1・P2・P3。(1) 最終トラックの終端で再開位置を先頭0秒に戻したあと、✕や別作品の再生で最終トラックの末尾が保存し直される（ended のあとも item と loaded が残る。playerController.ts:266-268,322,359-361、usePlayer.ts:117-119）。(2) loadTrack コマンドの positionSec を実行側が捨て（usePlayer.ts:133）、位置は pendingResumeRef だけで決まるため、再試行はトラックの先頭から始まる。(3) ロード失敗やスキップ時にエンジン位置0秒を resume として保存し、サーバーの続きの位置を消す。(4) end を持たないトラックでは HTML の発火順（timeupdate→pause→ended）で pause が paused にし、次曲を autoplay:false で読む経路がコード上成立する（audioEngine.ts:73,79、playerController.ts:420-427）。実機で確かめ、成立するなら直す。テストの FakeAudio は ended だけを発火していて契約を写していない。再開位置はコマンドの引数で渡す一本の経路にし、保存してよい状態かは reducer が決める形を目指す。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 聴き終えたあとに✕・別作品の再生・root 再設定のどれをしても、再開位置は先頭トラックの0秒のまま残る
- [ ] #2 再開位置からの再生でロードが失敗し再試行したとき、元の再開位置から再生が始まる
- [ ] #3 ロードに失敗した・再生可能になる前にスキップしたトラックでは、サーバーの再開位置を上書きしない
- [ ] #4 再開位置は loadTrack の引数だけで実行側へ渡り、pendingResumeRef による別経路が無くなる
- [ ] #5 テストの FakeAudio が終端で timeupdate・pause・ended を実ブラウザと同じ順に発火する
- [ ] #6 end を持たないトラックが2本以上ある作品を実ブラウザで最後まで流し、次曲へ自動で進むことを確かめた（進まなければ直した）
<!-- AC:END -->
