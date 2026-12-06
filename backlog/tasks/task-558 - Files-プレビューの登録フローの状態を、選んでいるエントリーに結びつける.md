---
id: TASK-558
title: Files プレビューの登録フローの状態を、選んでいるエントリーに結びつける
status: To Do
assignee: []
created_date: '2026-12-06 01:36'
labels:
  - files
  - bug
dependencies: []
priority: high
ordinal: 710000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の F1・F3（FilePreviewMedia 分）とコメントのずれ。FilePreviewWorkActions に key がなく（FilePreview.tsx:161）、registerPreview・pendingProjection・確認ダイアログの state（FilePreviewWorkActions.tsx:90-94）が選択の変更をまたいで残る。反映待ちの通知が別エントリーの下に残り、「一覧へ反映する」は新しい entry.path を投影する。preview の取得中に選択を替えると、A の preview を初期値にしたまま B のパスで登録ダイアログが開く。RegisterWorkDialog の [folderPath, preview] リセット effect は実質効いていない。FilePreviewMedia の useMediaLoadError も [src] の effect で後追いリセットし、新しい src の最初の描画で前のエラー表示を出す。useFilesNavigation.ts:3 と FilesView.tsx:3-4 のコメントは「受動スタックはクリックしない」と書くが、goUp と ColstackBackButton で戻れる。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 フォルダーを登録して反映待ちの通知が出たまま別のエントリーへ移ると、通知は移った先に出ない
- [ ] #2 preview の取得中に選択を替えても、登録ダイアログは押した時点のフォルダーの preview とパスで開く
- [ ] #3 RegisterWorkDialog と FilePreviewMedia から、props の変化を追ってリセットする effect が無くなる
- [ ] #4 読み込みエラーの画像から別の画像へ移ったとき、前のエラー表示が1フレームも出ない
- [ ] #5 useFilesNavigation.ts と FilesView.tsx のコメントが今の挙動と一致する
<!-- AC:END -->
