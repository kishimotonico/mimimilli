---
id: TASK-572.9
title: route が検索条件を持ち、URL を欄ごとのパラメーターにする
status: Done
assignee: []
created_date: '2026-12-07 09:35'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - client
dependencies:
  - TASK-572.8
parent_task_id: TASK-572
priority: high
ordinal: 733000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.8。

route が検索条件を持ち、URL を欄ごとのパラメーターにする。

route:
```ts
type LibraryRoute = { folderId; query: LibraryQuery | null /* null は保存どおり */; group: string | null; selectedWorkId; sort: SortId | null; carriedSort: SortId | null; groupSort; seed };
```
今の LibraryUrlState の selectedTags と q はなくし、検索条件に入れる。

URL（/library/<id>?group=…&work=… に、query が null でないときだけ欄を足す）:
| kw | formatKeyword の文字列 | kw=耳かき -雨 |
| tag・not | 含む・除外のタグかパターンを1つずつ繰り返す | tag=癒し&not=ASMR&not=cv/* |
| added | <日>d・<日>d-before・<年>・<始め>~<終わり>（YYYY-MM-DD、片方は省ける） | added=7d、added=2026-12-01~2026-12-07 |
| played | 1（ある）・0（ない）・<日>d・<日>d-before・範囲 | played=30d-before、played=2026-12-01~ |
| len | <下限分>~<上限分>（片方は省ける） | len=~20、len=20~60 |
| fav・err | 1・0 | err=1 |
| ex | extra のルートの子ごとに木の JSON を1つ | |
| none | 値なし。保存の条件を全部外した状態 | ?none |
（例はアドレスバーでの見え方）
- 書き出しは欄の順を固定し、URLSearchParams を使わずに組み立てる。値は encodeURIComponent で逃がし、%3A（:）と %2F（/）だけを戻す（空白は %20、+ は %2B）
- 読むときは ? の後ろを & と最初の = で分け、decodeURIComponent で戻す。+ は空白に読み替えない（+ はタグの文字に使われうる）。この規則はライブラリの URL のパラメーター全部（group・work・sel を含む）に当てる。今 url.searchParams で読んでいるところ（navigationUrl.ts の sel など）も同じ読み方に直す
- 読めないパラメーターは外して console.warn、残りを libraryQuerySchema に通し、通らなければ欄を全部外して保存どおり。トーストは出さない。いまの tags=・q= は読まない
- 保存どおりと同じ条件になったら query を null に戻す（補正、履歴は置き換え）。条件式つきのビューを開いただけなら ex は出ない

解決: query = route.query ?? folder.query、changed = route.query === null ? [] : changedFields(folder.query, route.query)、modified = changed.length > 0。

遷移の純粋関数（定義の一覧を受け取らず、解決済みの値を呼び出し側が渡す。どれも normalizeQuery を通す）:
- openLibraryFolder(route, folderId, carry): query null・group null・sort null・carriedSort carry・新しい seed
- setLibraryQuery(route, baseQuery, next, history: "push" | "replace")
- resetLibraryQuery(route): 「戻す」。query null・sort null、履歴を積む
- openLibraryTag(route, term, carry): 「すべて」＋ tags.all [term]
- addLibraryTag(route, baseQuery, term): Ctrl+クリック・Ctrl+Enter・クイックオーバーレイの追加
- narrowLibraryByKeyword(route, baseQuery, terms, heldKind, carry): heldKind が値一覧なら「すべて」＋{ keyword }、それ以外はキーワードを置き換える
- searchLibraryInAll(route, carried, carry): 0件の「『すべて』で探す」。保存と違う条件だけ（タグは保存に無いタグだけ、条件式は違えば全部）を持っていく
- selectLibraryGroupValue / backToLibraryValueList: group だけを変え、条件は保つ

画面の中の判定（エラーの一括解除バナー・お気に入りの空状態・お気に入りの切り替えで取り直すか）は今の条件の欄で決める。選択のスコープ viewSelectionScopeKey はビューの ID・今の条件・選んだ値。

このタスクの画面: チップ列はタグを今の × と「＋絞り込み」で足し外しでき、ほかの条件は chipText の文言で読み取りで並べる（バーの部品は TASK-572.10 以降）。トップバーの検索欄は残し keyword を読み書きする。?q= を見ている smoke（library.smoke.spec.ts:178・:1063、saveSearch.smoke.spec.ts:74 付近）を kw= に書き直す。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 全部の欄を埋めた検索条件で、URL に書いて読み戻すと同じ検索条件になる単体テストがある（+ を含むタグ、空白を含む語、パターン、ex を含む）
- [x] #2 group・work・sel を含むライブラリの URL のパラメーターで、+ が空白に読み替えられない
- [x] #3 読めないパラメーターは外れ、検証を通らない組み合わせは保存どおりに戻り、tags=・q= の古い URL は条件なしで開く
- [x] #4 保存どおりと同じ条件になると query が null に戻り、URL から欄のパラメーターが消える
- [x] #5 保存済みの条件（最近追加の追加日、お気に入りなど）がチップ列に文言で出る
- [x] #6 0件の「『すべて』で探す」が保存と違う条件だけを持っていく
- [x] #7 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
削除・移したテストの行き先
| 元のテスト | 行き先 |
|---|---|
| librarySearchDebounce.test.ts（useLibraryDebouncedSearchQuery の間引き・空への即時反映・AbortSignal） | 間引きと IME は topBarSearch.test.ts（useKeywordInput: 250ms の間引き・IME の変換中は書かない・外から keyword が変わったら下書きを捨てる・移った先に書かない・組めない語は欄に理由）。AbortSignal の伝播は libraryWorksPaging.test.ts（作品一覧）と useGroupValuesQuery.test.ts（値一覧） |
| chipGuard.test.ts（chipAddFailure・viewQuery 検索語） | queryEdits.test.ts（withTagTerm の事前検査・withKeyword の語の AND と引用符・11語の失敗・changedQuery） |
| carriedSort.test.tsx | libraryRouteSync.test.tsx に改名。補正を carriedSort と保存どおりの null の2つに広げたテストを足した |
| workPatchInvalidation.test.ts の worksSelection 検索語（空白・引用符・空白だけ） | queryEdits.test.ts の withKeyword。worksSelection は本文が今の検索条件・並び・seed のままであることを確かめる1本 |
| navigationUrl.test.ts の tags=・q= の往復 4本 | libraryQueryUrl.test.ts と navigationUrl.test.ts の kw=・tag=・not=（固定の例と、乱数の性質テスト）。@ 始まりのタグは検索条件の検証で落ちて保存どおりに戻る1本 |
| libraryNavigationActions.test.ts の removeLibraryTag・clearLibraryTags・setLibrarySearchQuery | setLibraryQueryAtom（push・replace）・narrowLibraryByKeywordAtom・restoreField 相当は libraryRouteSync.test.tsx の × と ?none |
| WorksEmptyState.test.tsx / saveSearch.test.ts の selectedTags・q | route.query から変わった欄（view.changed）で判定する形に書き換え |

挙動の変化・削除したテスト（追記）
| 元 | 今 |
|---|---|
| tags=@year/… のように @ で始めるタグ（旧 URL の擬似タグ）は、そのタグだけを拒否して warn し、残りは使っていた | @ のタグを含む検索条件は検証を通らないので、検索条件ごと保存どおり（null）に落ちて warn する（navigationUrl.test.ts の @ のタグ） |
| sel=dlsite%2Fwork.mp3 | sel=dlsite/work.mp3（: と / だけ戻して書く。appReconfiguringScreen.test.tsx の期待を直した） |
| 値一覧での空文字入力の2本（setLibrarySearchQueryAtom: 空文字は何もしない／入力のまま空白を保つ） | 空の語は route に書かず（setKeyword([]) は欄を外す）、入力中の空白は欄の中の下書きが持つ（topBarSearch.test.ts の「語を消して続けて打っても、入力中の空白が消えない」）。空にする操作は libraryNavigationActions.test.ts の「キーワードを空にすると保存どおりに戻る」 |
| folderWorksResetKey の「検索語の正規形（前後の空白）で同じキー」 | キーは route が持つ正規形の検索条件から作るので、空白の違いは route に入る前に畳まれる（queryEdits.test.ts の withKeyword、topBarSearch.test.ts） |
<!-- SECTION:NOTES:END -->
