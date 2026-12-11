---
id: TASK-586
title: 作品をまたぐプレイリストを作る
status: To Do
assignee: []
created_date: '2026-12-11 09:16'
updated_date: '2026-12-11 16:59'
labels:
  - library
  - player
dependencies: []
priority: high
ordinal: 766000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
DRAFT-81 の実装の親。設計案と回答は backlog doc-21（作品をまたぐプレイリストの設計案）。統合ブランチ feat/playlist。入れる順は ADR とモック →（保存の API・中身を読む API・記録の時刻・キューの保存の形）→ サイドバーと route → 画面と再生 → 足す・直す → ドラッグと残りの入口。master へのマージはユーザーの確認後。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 子タスクがすべて完了し、feat/playlist の最終レビューを通っている
- [ ] #2 ユーザーが実際のアプリでプレイリストを作って聴ける状態になっている
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
最終レビュー指摘を task-586-final で直した。プレイリストのキャッシュを作品側の無効化の集合と root 再設定へ加え、キーを list/allDetails/detail/containing に整理。Files の登録解除の確認にプレイリストの一文を追加。サイドバーの自動スクロールを SidebarScroll へ移した。常に真の条件・古いコメント・未使用 export を整理。pagehide の組み立てを playbackRecords へ移して単体テストを足し、古い続きからの応答を捨てる分岐のテストも追加。design-system・ADR-0052/0053・HANDOFF・requirements を現状へ書き換えた。

最終レビュー指摘の修正（task-586-final）: 取り消しは詳細を読んで作成時の項目だけ外す／項目編集の送信をプレイリストごとに直列化（sendInOrder）／作品まるごと0トラックは no_tracks／詳細の展開を作品ごとに1回／詳細404で一覧から外して退避／ADR-0053・design-system 書き換え／allDetails 削除。Codex 6 は不採用。
<!-- SECTION:NOTES:END -->
