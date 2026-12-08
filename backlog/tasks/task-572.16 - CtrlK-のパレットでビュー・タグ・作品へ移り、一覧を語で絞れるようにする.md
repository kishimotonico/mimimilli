---
id: TASK-572.16
title: Ctrl+K のパレットでビュー・タグ・作品へ移り、一覧を語で絞れるようにする
status: Done
assignee: []
created_date: '2026-12-07 09:37'
updated_date: '2026-12-08 20:08'
labels:
  - library
  - client
  - server
  - ui
dependencies:
  - TASK-572.15
parent_task_id: TASK-572
priority: medium
ordinal: 740000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.15。DRAFT-83（⌘K の移動パレット）をこのタスクに取り込んだ（ドラフトは archive 済み）。範囲はビュー・タグ・作品へ移ることと一覧を語で絞ることまでで、設定・スキャン・ファイルへの移動は入れない。

server:
- GET /api/library/lookup?q= → { under: { path, count } | null, tags: { tag, count }[], works: { id, title, rjCode }[] }。q は trim して空なら 400。照合は japaneseSortKey で畳んだキー
- アダプタに lookupLibrary(q) を足す（real と fixture）。タグは tags.search_key の部分一致で全作品での件数の多い順に5件。作品は RJ コードの完全一致 → タイトル（works.title_sort_key）の前方一致 → 部分一致の順、それぞれタイトル順で5件。入力がパスか prefix のラベルに当たれば、そのパターンの作品数（under）も返す

開き方:
- トップバーの検索欄（TopBar.tsx）をなくし、「検索」ボタン（虫眼鏡、Ctrl K の印つき）を置く。空いた幅は再生中の表示に回す
- Ctrl+K で開く。ライブラリ・作品ページに加えてファイルでも開く（ファイルから選んだタグや「絞る」は mode を library にして保持しているライブラリに効かせる）。値一覧の見出しの欄（.mll-vsearch）に data-search-shortcut-scope を足し、その中でも開く
- ほかの入力（「＋タグ」、ポップオーバー、作品の編集など）の中では横取りしない。ダイアログが開いているときは開かない（hasDialogLayer）。ポップオーバーが開いていてフォーカスが入力でなければ、閉じてから開く。ダイアログの層（DialogLayer.tsx）に載せる

候補（並びは常に ビュー → タグ → 作品 → 一覧を絞る。見出しで区切る）:
| ビュー | 定義の名前と入力を japaneseSortKey で畳んで部分一致、3件、サイドバーの順。フォルダーのアイコンと名前。Enter でそのビューを開く |
| タグ | lookup の tags。入力がパスか prefix のラベルに当たれば先頭に cv/*（「cv/ で始まるタグすべて」）。タグのアイコン・TagText・全作品での件数。Enter で「すべて」＋そのタグ、Ctrl+Enter で保持しているライブラリに足す（作品詳細のタグのクリック・Ctrl+クリックと同じ） |
| 作品 | lookup の works。ディスクのアイコン・タイトル・RJ コード。Enter で作品ページ |
| 一覧を絞る | 打った語そのもの（- の付いた語は除外する語）。「『耳かき -雨』で絞る」、右に絞る先の名前と件数（limit: 0）。Enter で絞る先のキーワードを置き換える（narrowLibraryByKeyword）。保持しているライブラリが値一覧なら「すべて」を絞る。履歴を1つ積む |
- - の付いた語はタグと作品を引くのに使わない（タグの NOT にはならない）
- 打つのが止まって 120ms で口を引き、ビューと口の結果がそろってから1度に出し直す。出し直すまでは前の候補を薄く出す。その間の Enter はそろうのを待って新しい先頭を開く
- 何も打っていないときはビュー（サイドバーの順に5件）と最近再生（last-played のソートで5件）
- 選んでいる行は出し直すたびに先頭へ戻す。「一覧を絞る」は末尾で ↓ で選ぶ。候補がそれだけなら先頭
- 足元にキーの表示。Ctrl+Enter の行き先は名前で出す（「Ctrl Enter 『お気に入り』に足す」、値を選んでいれば「CV別 › 霧島レイ」）。タグの行を選んでいるときだけ
- 変換中のキーは isComposingKey で弾き、変換の確定の Enter では選ばない。候補は確定してから引き直す

client/tests/unit/topBarSearch.test.ts と、トップバーの検索欄を使う smoke（saveSearch・library・workSelection・workContextMenu）を書き直す。design-system.md と ADR-0041 の ⌘K の記述を合わせる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 lookupLibrary の real と fixture が同じ結果を返す契約テストがある（RJ コードの完全一致、タイトルの前方一致と部分一致の順、パターンの件数を含む）
- [x] #2 Ctrl+K がライブラリ・作品ページ・ファイル・値一覧の見出しの欄で開き、「＋タグ」の入力の中とダイアログが開いているときは開かない
- [x] #3 候補がビュー → タグ → 作品 → 一覧を絞るの順に、口の結果がそろってから1度に出る
- [x] #4 タグの Enter で「すべて」＋そのタグ、Ctrl+Enter で保持しているライブラリに足される
- [x] #5 「一覧を絞る」で「耳かき -雨」が保持しているライブラリのキーワードを置き換え、値一覧からは「すべて」を絞る
- [x] #6 日本語入力の変換確定の Enter で候補が開かない
- [x] #7 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09、持ち主が実機の IME で5つの手順を確かめた（問題なし）。
<!-- SECTION:NOTES:END -->
