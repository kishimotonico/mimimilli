---
id: TASK-544
title: 作品詳細と再生中の画面を作品ページに統合し、編集をその場で行う
status: Done
assignee: []
created_date: '2026-12-03 15:45'
updated_date: '2026-12-03 18:24'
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
- [x] #1 子タスク6件が完了し、統合ブランチ feat/work-page に集約されている
- [x] #2 統合ブランチで pnpm check && pnpm test と pnpm test:smoke が通る
- [x] #3 広い幅・狭い幅の作品ページ、右ペイン、バー・ポップアップ・集中モード、編集とDLsiteの各状態を実機で撮り、mock.html の対応する状態と並べて意図しない差がない
- [x] #4 統合ブランチ全体の最終レビュー（Fable）を通っている
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
最終の docs 突き合わせで見ること（TASK-544.1 の申し送り）: ADR-0044 の集中モードの履歴（URLに出さず開くと1件積み閉じると1件戻る）と TASK-544.2 の実装の一致、HANDOFF.md のプレイヤー節へ新しいファイル名を入れるか、ADR-0028 の作品編集ダイアログ一括保存（useEditWorkSourceMutation）の記述を TASK-544.4 後に直す、dlsite.md の WorkStatusWarnings の記述が TASK-544.3 後も成り立つか。docs/adr/README.md には一覧が無い方針なので TASK-544.1 AC#2 の一覧部分は不要と判断。

統括の決定: 各タスクの .trash-<ID>/ はコミットに入れたまま進め、統合ブランチの最後に git rm -r --cached でまとめて索引から外すコミットを作る（git rm --cached は統括の権限で通ることを確認済み）。

最終の docs 突き合わせ追加: ADR-0044・design-system に「再生中でも再生履歴を消せる」と書いていれば「プレイヤーに読み込まれている作品では無効」に直す（TASK-544.6 の決定）。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
作品詳細・再生中の層・編集ダイアログを作品ページに統合（ADR-0044）。集中モードを独立した層にし、編集はその場で即時保存＋元に戻す、DLsite はポップオーバーと差分ダイアログ、作品ごとに再生履歴を消せる（プレイヤーに読み込まれている作品では無効）。全体検証（check・test・smoke・モックとの実機比較）、Fable の横断レビュー、Codex レビューを経て修正済み。
<!-- SECTION:FINAL_SUMMARY:END -->
