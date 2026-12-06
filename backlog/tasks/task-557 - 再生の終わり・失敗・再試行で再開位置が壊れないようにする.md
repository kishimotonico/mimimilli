---
id: TASK-557
title: 再生の終わり・失敗・再試行で再開位置が壊れないようにする
status: Done
assignee: []
created_date: '2026-12-06 01:36'
updated_date: '2026-12-06 04:12'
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
- [x] #1 聴き終えたあとに✕・別作品の再生・root 再設定のどれをしても、再開位置は先頭トラックの0秒のまま残る
- [x] #2 再開位置からの再生でロードが失敗し再試行したとき、元の再開位置から再生が始まる
- [x] #3 ロードに失敗した・再生可能になる前にスキップしたトラックでは、サーバーの再開位置を上書きしない
- [x] #4 再開位置は loadTrack の引数だけで実行側へ渡り、pendingResumeRef による別経路が無くなる
- [x] #5 テストの FakeAudio が終端で timeupdate・pause・ended を実ブラウザと同じ順に発火する
- [x] #6 end を持たないトラックが2本以上ある作品を実ブラウザで最後まで流し、次曲へ自動で進むことを確かめた（進まなければ直した）
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
実ブラウザ検証（master と同じコード、fixture new-work の RJ501002、end なし4トラック）: 再生中の audio の src を3秒の無音WAVに差し替えて終端を起こすと、pause（paused=true, ended=true）→ 1〜5ms 後に ended の順で発火し、次トラックが読み込まれるが一時停止のまま止まる（play は出ない）。2回再現。headless では2250秒WAVの終端近くへのシークで ended が出ないため、差し替えで代用した。

聴了後にユーザーがシークで戻した場合は、その位置を保存してよい（ユーザーの意思を優先。AC1 は聴き終えた直後の操作で0秒が残ることを指す）

preload が効かない環境で、一時停止中の送りのあと再生前の ✕ は保存しない（新トラックの位置は0で失うものがない）

修正後（d4f095a6）の実ブラウザ検証: 同じ差し替え手順で 1→2、2→3、3→4曲目とも pause→play()→ended→play→playing の順で自動再生された（3回一致）。最後のトラックの終端では一時停止の表示に戻り、次曲の読み込みも巻き戻しもない。聴了直後に resume が先頭トラックの0秒になり、✕ のあとも変わらず、作品ページは「最初から再生」を出す。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
保存の可否を engineReady と canSaveResume に一本化し、再開位置を loadTrack.positionSec の1経路にした。終端由来の pause を通知しないことで end なしトラックの自動送りの停止も直した。Opus レビュー2周と Fable の最終レビューの指摘を反映。pnpm check・フルの pnpm test が通過。実ブラウザで修正前の自動送り停止の再現と修正後の自動再生・聴了後の再開位置を確認。smoke の失敗はネットワーク変化による初回表示の失敗で、master でも同じ形で落ちることを確認した。
<!-- SECTION:FINAL_SUMMARY:END -->
