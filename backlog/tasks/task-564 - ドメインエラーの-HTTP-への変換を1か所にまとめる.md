---
id: TASK-564
title: ドメインエラーの HTTP への変換を1か所にまとめる
status: Done
assignee: []
created_date: '2026-12-06 01:37'
updated_date: '2026-12-06 11:52'
labels:
  - server
  - refactor
dependencies: []
priority: medium
ordinal: 716000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の V7。変換が onError（app.ts:133-180）・throwSourceCommandError（lib/httpError.ts）・ルートごとの instanceof（routes/works.ts:66-286 など）の3か所に分かれ、新しいルートで catch を書き忘れると500になる。real アダプタ内の MetaUnregisterError（workRegister.ts:58）は routes から import できず、DELETE /works/:id では500、一括の登録解除では failedIds として報告され、1件と一括で結果が食い違う。ScanSession.registerCandidates はプログラムのバグを含む全例外をメッセージにして failures に入れる。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 ドメインエラーは code を持つ共通の基底クラスで errors 側に定義され、HTTP への写像は onError の1か所だけにある
- [x] #2 ルートからドメインエラーのための try/catch と instanceof が無くなる
- [x] #3 エラー応答の契約テストが fixture と real の両方で通る
- [x] #4 登録解除の退避の失敗（矛盾・ファイル操作の失敗）は、1件なら 409 conflict、一括なら failedIds として報告され、どちらも 500 にならない
- [x] #5 候補登録の failures にはドメインエラーとファイル単位の FS エラーだけが入り、それ以外の例外は 500 として扱われる
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
受け入れた挙動: 一括の登録解除でファイル単位でない FS エラー（ENOSPC・EROFS・EXDEV 等）が出たら途中で 500 になり、それまでに消した分は応答に載らない。環境全体の異常として扱う。fixture の POST /works は実在を検証しない（fixture の FS は作品から作る合成ツリーで正本ではない）ので、存在しないパス→404 は real だけで確かめる

受け入れた挙動（最終レビュー）: カバー保存でファイル単位でない FS エラー（ENOSPC・EROFS・EXDEV 等）は CoverSaveError に包まず 500 internal（DLsite 適用・作品登録）。候補の一括登録ではそこで全体が止まる。確定後の unlink 失敗で退避メタが残った直後に同じフォルダーを再登録→再解除すると 409（次のフルスキャンで回収される）

受け入れた挙動（busy）: 一括タグ操作はロック待ちの時間切れ（同期の待ち、最大5秒）を failedIds にして続行する。ロックが残った作品が複数あると待ちが重なるが、mtime から10秒を過ぎたロックは奪えるので、クラッシュ後の残骸なら合計はおよそ10秒で頭打ちになる。メタのロックを非同期の待ちにするのは別件
<!-- SECTION:NOTES:END -->
