---
id: TASK-544.1
title: 作品ページ統合の ADR-0044 と design-system.md を書く
status: Done
assignee: []
created_date: '2026-12-03 15:46'
updated_date: '2026-12-03 15:55'
labels:
  - docs
dependencies: []
parent_task_id: TASK-544
priority: high
ordinal: 670000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品ページ統合（TASK-544）の決定を ADR と design-system.md に書く。実装と並行で進め、文書は確定モック（mock.html v3）と plan.md に合わせる。資料はメイン作業ツリーの tmp/redesign-work-page/（gitignore 下で worktree には無い）。モックの状態は mock.html のハッシュ名で示す。

ADR-0044（新規）:
- 決定: 作品を大きく見る場所は作品ページ `/work/:id` だけ。右ペインは見るだけ。編集は作品ページのその場で、項目ごとの即時保存とトーストの「元に戻す」。再生中の層の通常モードはなくし、集中モード（今の没入）はどの画面にも重なる独立した層。Esc は集中モードだけを閉じる。作品ごとに再生履歴を消せる
- 置き換える決定: ADR-0041 の「再生中の層」（通常モード）と「没入中の Esc で層ごと閉じる」、ADR-0025 の「作品編集ダイアログの一括 draft 保存」
- 採らなかった案: v1 のタブ「トラック / 情報」案、ファイルモード側で作品詳細を成り立たせる案、再生中の層を残す案。理由は mock-spec-v2.md・review-fable.md・review-opus.md を参照
- 範囲外として DRAFT-87、複数トラックリストの切り替え（DRAFT-81 系）

design-system.md:
- アイコンの語彙: ⤢ 集中モードに入る / ⤡ 出る / ⌃⌄ バーとポップアップの切り替え / × 閉じる（バーでは再生を終える）/ ↗ 作品ページ。1アイコン1意味
- 作品ページ: ヒーロー（カバー220・タイトル30px・列880）、内容幅1000px以上で列1160の「トラック｜情報（280px、上に貼り付く）」、未満で縦に積む。貼り付く帯はトラック見出しの1段だけ。長いタイトルは33字以上25px・57字以上22px。タグは先頭8個＋「+N」
- 情報欄: 値だけを静かに見せ、入力欄は押してから。編集の合図はホバーの ✎・×・＋ でそろえる。タグチップの × はチップの内側
- 右ペイン: 見るだけ。長いタイトルは19px／17px（4行で省略）
- 「作品編集ダイアログ」の節など、今の構成に合わなくなる記述を書き換え・削除する。見送ったUI案（10件上限）に没案を足す
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docs/adr/0044 が追加され、決定・置き換える決定・採らなかった案（タブ案、ファイル側で作品詳細を成り立たせる案、再生中の層を残す案）と理由が書かれている
- [x] #2 ADR-0041・ADR-0025 の置き換えられた箇所に ADR-0044 で置き換えた旨の1行があり、docs/adr/README.md の一覧に ADR-0044 がある
- [x] #3 design-system.md にアイコンの語彙（⤢ ⤡ ⌃⌄ × ↗）が1アイコン1意味で書かれている
- [x] #4 design-system.md に作品ページの寸法と2列・縦積みの切り替え幅、貼り付く帯、長いタイトルの段階、タグの8個＋「+N」、情報欄の見せ方、チップ内の ×、右ペインの寸法が書かれ、mock.html の値と一致している
- [x] #5 作品編集ダイアログなど、統合後の実装に合わなくなる記述が design-system.md と docs/ から無くなり、見送ったUI案が10件以内で更新されている
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
docs/adr/README.md は一覧を持たない方針（一覧は adr/ ディレクトリ、docs/README.md 12行目）なので索引は足していない。AC#2 のうち ADR-0041・0025 の置き換えの1行は済み
<!-- SECTION:NOTES:END -->
