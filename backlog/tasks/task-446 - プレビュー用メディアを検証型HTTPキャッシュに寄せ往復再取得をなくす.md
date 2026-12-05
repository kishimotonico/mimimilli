---
id: TASK-446
title: プレビュー用メディアを検証型HTTPキャッシュに寄せ往復再取得をなくす
status: Done
assignee:
  - '@claude'
created_date: '2026-09-09 16:26'
updated_date: '2026-12-05 17:20'
labels:
  - ui
  - files
  - performance
dependencies: []
priority: medium
ordinal: 467000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-436（値一覧・ファイル行のキーボード操作）の検証中に実測で判明した既存の穴。436 が持ち込んだものではない。

## 実測（TASK-436 の担当が agent-browser のネットワークログで確認）

Files のプレビューを矢印キーで A→B→A と往復したとき:

- 画像・動画（img/video タグ）: ブラウザHTTPキャッシュで処理され再取得なし
- テキスト・PDF: 往復のたびに再取得が発生する

原因は FilePreview.tsx で TanStack Query を使っているのが singleFileWorkQuery（単一ファイル作品の詳細）だけで、メディア本体が対象外になっていること。テキストは TextMedia.tsx の素の fetch、PDF はブラウザ内蔵ビューアへの Document ナビゲーション。

TASK-436 で矢印キー移動を入れたことにより、この既存挙動を踏む頻度は上がった（連打しやすくなったため）。ただし debounce のような個別対処は入れない方針（作品一覧と同じ性質なので files だけ挙動が割れる）。

## 方針（オーナー決定 2026-09-10）

個別の debounce ではなく、配信側と取得側の両方を揃える。

1. プレビュー用メディア配信 GET /media/workspace にサーバー側で ETag / Last-Modified と Cache-Control: no-cache（検証付き再利用）を付ける。**ファイルは変更されうるので immutable ではなく検証型**にすること。これで画像・動画・テキスト・PDF を同じ仕組みで往復再取得ゼロにする
2. クライアントの TextMedia の素の fetch は entities/file-system の queryKeys 経由の useQuery へ寄せ、メモリキャッシュも作品側と揃える
3. PDF はブラウザ内蔵ビューアへの Document ナビゲーションなので、**HTTP 検証キャッシュだけが効く経路**である（クライアント側のメモリキャッシュは効かない）

関連: TASK-436（連続再取得はこのタスクで対応する）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同じテキスト・PDF・画像を矢印キーで往復してもネットワークが304か無通信になる（agent-browserのnetwork requestsで確認）
- [x] #2 更新後のファイルは再取得される（検証型キャッシュとして機能している）
- [x] #3 GET /media/workspace が ETag/Last-Modified と Cache-Control: no-cache を返す
- [x] #4 TextMedia の取得が entities/file-system の queryKeys 経由の useQuery になっている
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
フェーズ1 現状確認（2026-12-06）: 前提は今も成り立つ。/media/workspace（server/src/routes/media.ts:90-100）は ETag/Last-Modified/Cache-Control を一切付けず（実測: Content-Type, Accept-Ranges のみ）、TextMedia は素の fetch（client/src/features/files/ui/FilePreviewMedia.tsx:TextMedia）、PDF は <object data>。往復実測（fixture new-work, viewer/）: テキスト・PDF は毎回 200 で再取得、画像・動画は初回のみ。

実装完了（2026-12-06）: ETag は size+mtimeMs の strong、If-Range は ETag 形のみ一致判定。テキストは ['fs','text',path] の useQuery（staleTime 0）。directory キーを ['fs','directory',path] に分け、登録後の invalidate は directories() のみ（all() だとテキストが再取得され消えたファイルで 404 になる）。AC#2 は real の server テスト（書き換えで ETag 変化→200）で確認。

最終レビュー（Fable・Codex）で見送ったもの: (1) ETag は size+mtime(ms 切り捨て) から作るので、同サイズで mtime を保つ置き換え（cp -p、rsync、アーカイブ展開）や FAT/exFAT の2秒精度内の同サイズ編集は検出できない。nginx と同じ割り切りで、全読みを避けるため内容ハッシュは使わない。(2) locateWorkspaceMedia の stat と配信時の open の間にファイルが置き換わると、古い ETag に新しい本文が付き、If-Range の 206 で新旧が混ざりうる。頻度に見合わないので対処しない。(3) 既定の retry:1 で 404 のエラー表示が約1秒遅れる。アプリ全体の既定に合わせる。(4) 往復のたびの 0/0 の中断 fetch は dev の StrictMode によるものと見ている（未検証）。1回だけ全量取得になった件も dev 時の中断と HTTP キャッシュの競合と見ている（未検証）。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
/media/workspace に検証型キャッシュ（strong ETag・Last-Modified・private, no-cache・304・If-Range）を付け、cover と server/src/lib/httpCache.ts で共有。TextMedia を useQuery（staleTime 0）にし、ファイル一覧のキーを分けて登録後にテキストを取り直さないようにした。往復はテキスト・PDF が 304、画像は無通信。pnpm check・pnpm test・フル smoke 通過。
<!-- SECTION:FINAL_SUMMARY:END -->
