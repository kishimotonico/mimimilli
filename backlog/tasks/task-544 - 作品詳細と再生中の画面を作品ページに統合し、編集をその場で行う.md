---
id: TASK-544
title: 作品詳細と再生中の画面を作品ページに統合し、編集をその場で行う
status: To Do
assignee: []
created_date: '2026-12-03 15:45'
labels:
  - ui
dependencies: []
priority: high
ordinal: 669000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品詳細（右ペインと `/work/:id`）と再生中の層（通常モード）に分かれていた「作品を大きく見る場所」を作品ページ `/work/:id` 1つにまとめ、編集はダイアログをやめて作品ページの上でその場で行う。今は同じ作品の表示が WorkDetail と NowPlayingView に重複し、⤢ のアイコンが3つの別操作に使われ、編集は一括 draft のダイアログと即時保存のタグ編集で保存モデルが割れている。これを、見る場所は作品ページ、右ペインは見るだけ、再生は バー・ポップアップ・集中モード、という形に整理する。

確定モック（オーナー承認 2026-12-04）と資料は gitignore 下なので、メイン作業ツリーの `tmp/redesign-work-page/` を見る（worktree には無い）。
- モック: `mock.html`（v3）。上部の操作バーで状態を切り替え、状態名は URL のハッシュ（例 `mock.html#single`、幅を固定するなら `#single-narrow`）
- 仕様: `mock-spec.md` → `mock-spec-v2.md` → `mock-spec-v3.md`（後のほうが優先）
- スクリーンショット: `mock-shots-v3/`（v3 で変えた箇所）、`mock-shots-v2/`（それ以外。複数プレイリストの切り替えが写っているものは v3 で取り下げ済み）
- 今の実装の棚卸し: `inventory-code.md`
- 計画: `plan.md`

進め方: 統合ブランチ `feat/work-page`（worktree `.worktrees/feat-work-page`）に子タスクを集約する。段階1で子1・2・3と子6のサーバー部分、子3の統合後に子4・5と子6のクライアント部分を並行で進め、最後に統合ブランチ全体を検証する。

子タスク:
1. ADR-0044 と design-system.md
2. 再生中の層をなくし、集中モードを独立させる
3. 作品ページの構成と、右ペインを見るだけにする
4. その場の編集（タイトル・タグ・関連URL）と取り消し（子3に依存）
5. DLsite 連携のポップオーバーと差分ダイアログ（子3に依存）
6. 作品ごとに再生履歴を消す（クライアント部分は子3に依存）

範囲外: DRAFT-87（右ペインの長いタイトルと多数タグ）、複数トラックリストの切り替え（DRAFT-81 系）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 子タスク6件が完了し、統合ブランチ feat/work-page に集約されている
- [ ] #2 統合ブランチで pnpm check && pnpm test と pnpm test:smoke が通る
- [ ] #3 広い幅・狭い幅の作品ページ、右ペイン、バー・ポップアップ・集中モード、編集とDLsiteの各状態を実機で撮り、mock.html の対応する状態と並べて意図しない差がない
- [ ] #4 統合ブランチ全体の最終レビュー（Fable）を通っている
<!-- AC:END -->
