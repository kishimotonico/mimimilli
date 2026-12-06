---
id: TASK-564
title: ドメインエラーの HTTP への変換を1か所にまとめる
status: To Do
assignee: []
created_date: '2026-12-06 01:37'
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
- [ ] #1 ドメインエラーは code を持つ共通の基底クラスで errors 側に定義され、HTTP への写像は onError の1か所だけにある
- [ ] #2 ルートからドメインエラーのための try/catch と instanceof が無くなる
- [ ] #3 登録解除の退避の矛盾は、1件でも一括でも同じ code で報告される（500 にならない）
- [ ] #4 候補登録の failures にはドメインエラーだけが入り、それ以外の例外は 500 として扱われる
- [ ] #5 エラー応答の契約テストが fixture と real の両方で通る
<!-- AC:END -->
