---
id: TASK-572
title: ライブラリの検索条件を欄の記録にし、絞り込みのバー・条件のモーダル・Ctrl+K のパレットで扱う
status: To Do
assignee: []
created_date: '2026-12-07 09:32'
updated_date: '2026-12-07 09:39'
labels:
  - library
dependencies: []
documentation:
  - docs/adr/0049-library-query-record-and-filter-bar.md
priority: high
ordinal: 724000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049（docs/adr/0049-library-query-record-and-filter-bar.md）の実装全体。検索条件を「種類ごとの欄を持つ1つの記録」（LibraryQuery。欄で表せない条件は extra の条件の木＝画面の「条件式」）にし、保存形・route・API で同じ型を使う。画面は、絞り込みのバー（効いている条件を全部チップで並べる）、条件のモーダル（全種類の行のフォーム。保存・編集のダイアログと同じ部品）、Ctrl+K のパレット（ビュー・タグ・作品へ移る、一覧を語で絞る）の3つ。ソートは引き継ぐのが基本で、既定と固定を持てる。

進め方:
- 統合ブランチ feat/library-search-bar に子タスクを積み、全部終えてから master へ入れる
- 順: .1 → .2 → .3 → .4（直列）→ .5。.6 は .3 の後に .5・.7 と並行できる。.7 は .5・.6 の後。そのあと .8 → .9 → .10 → .11 → .12・.13 → .14 → .15 → .16
- どの子タスクの終わりでも画面が動き、pnpm check・pnpm test・pnpm test:smoke が通るように切る。ただし .1 から .5 までの間は、保存済みの古い述語（hasPrefix・withinDays）を読めないので実データの DB では開けない（.5 の migration で解ける）。検証は fixture で行う
- docs/design-system.md のライブラリ節は、各子タスクが自分の変えた部分を書き換える。チップの「種類: 値」の原則・値札の省略形・取り消し線を除外に使わない理由もここに書く
- ADR-0040（条件の木・評価の所有権・並び順・既定のスマートフォルダー・保存先・件数・HTTP の契約・条件の編集・移行）、ADR-0041（サイドバー・ソートメニューと保存の操作・切り替えと検索の行き先・AppRoute と URL・履歴エントリーの状態・次の段階の ⌘K）、ADR-0005（決定5のタグの正規形）は ADR-0049 で上書きした。実装に合わせて古い記述を残さない
- Windows 実機での確認（サーバーのタイムゾーンの取り方、移行の pnpm db のコマンド）は、子タスクではなくこの親の受け入れ条件として統合ブランチの最終確認で行う。Windows 実機は別の PC で、受け渡しは git だけ

範囲外: 条件式を文字で打つ入力と画面で組む編集（DRAFT-98「条件式を文字で打つ入力と、OR を画面で作る手段を設計する」）、評価の欄（DRAFT-36）、パレットからの設定・スキャン・ファイルへの移動。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 子タスクがすべて完了している
- [ ] #2 統合ブランチで pnpm check・pnpm test・pnpm test:smoke が通る
- [ ] #3 Windows 実機で、起動ログにタイムゾーンの警告が出ず（IANA 名が取れている）、日本時間の元日 0〜9 時に追加した作品がその年の追加年に入る
- [ ] #4 Windows 実機で、ADR-0049「移行」の pnpm db の2つのコマンドが動き、更新後に既定のビューが入り直す
- [ ] #5 ADR-0040・0041・0005 の上書きした節と docs/design-system.md のライブラリ節が実装に合っている
<!-- AC:END -->
