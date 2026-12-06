---
id: TASK-558
title: Files プレビューの登録フローの状態を、選んでいるエントリーに結びつける
status: Done
assignee: []
created_date: '2026-12-06 01:36'
updated_date: '2026-12-06 04:12'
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
- [x] #1 フォルダーを登録して反映待ちの通知が出たまま別のエントリーへ移ると、通知は移った先に出ない
- [x] #2 RegisterWorkDialog と FilePreviewMedia から、props の変化を追ってリセットする effect が無くなる
- [x] #3 読み込みエラーの画像から別の画像へ移ったとき、前のエラー表示が1フレームも出ない
- [x] #4 useFilesNavigation.ts と FilesView.tsx のコメントが今の挙動と一致する
- [x] #5 preview の取得中に別のエントリーへ選択を替えると、取得していたフォルダーの登録ダイアログは開かず、移った先にも出ない
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- 登録フローの状態は FilePreviewWorkActions を key={entry.path} で作り直して選択に結びつける。登録ダイアログは開くたびの連番を key にし、folderPath は entry.path
- 一覧への反映待ちは features/files/model/filesWorkActionState.ts の atom（パス→結果）に持つ。Files での登録解除・反映成功・root 再設定で消える。Files 以外の経路（スキャン・ライブラリ側の登録解除）で反映が済んでも通知は残るが、押せば再投影かエラーのトーストで実害が小さいので対応なし
- 登録・登録解除・取り込みの進行中は mutationKey（WORK_MUTATION_KEYS）と useIsMutating で、パスまたは workId を含めて判定する。preview 取得は GET で戻った先では結果を捨てるため、mutation の isPending のまま
- AC3 は MediaLoadGuard の key={src} で担保する。FilePreviewMediaError.test.tsx は、key を外すと落ちる見張りとして残す
- 登録の送信中に履歴の戻る等で選択が替わりダイアログが消えたときの失敗通知は対応なし（送信中に履歴を動かす必要があり、失敗しても作品は一覧に出ないので再試行で気づける）
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
FilePreviewWorkActions を key={entry.path} で作り直し、反映待ちをパス単位の atom、進行中の操作を mutationKey と useIsMutating で引くようにした。リセット effect を key に置き換えた。Opus レビュー3周と Fable の最終レビューの指摘を反映。pnpm check・フルの pnpm test が通過。smoke の失敗は初回表示のネットワーク変化によるもので、落ちたファイルを workers=1 で流し直すと全件通過した。
<!-- SECTION:FINAL_SUMMARY:END -->
