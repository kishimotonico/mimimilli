---
id: TASK-572.7
title: client を検索条件の口へ切り替え、旧口・旧スキーマ・擬似タグを消す
status: Done
assignee: []
created_date: '2026-12-07 09:34'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - client
  - server
dependencies:
  - TASK-572.5
  - TASK-572.6
parent_task_id: TASK-572
priority: high
ordinal: 731000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.5・TASK-572.6。

client を検索条件を本文で送る新しい口へ切り替え、旧口と旧スキーマを消す。route はまだ今のまま（チップと検索語から検索条件を作って送る）。

- client を POST /api/library/works・work-ids・groups へ切り替える。キャッシュキーは本文で決まるので、定義を変えたときにそのフォルダーの作品・値を捨てる処理（useSmartFolderEditor.ts）と isGroupedWorksKey（folderWorksRequest.ts）は消す
- server の旧口 /smart-folders/:id/works・/:id/work-ids・/:id/groups と、旧スキーマ（conditionSchema の保存の形）を消す
- folder.condition を読む箇所を全部 folder.query へ: サイドバーのアイコン・件数・赤丸・作品のドロップ先・エラーの一括解除バナー・お気に入りの空状態・お気に入りの切り替えで取り直すか（extra に bookmarked があれば取り直す）・showsCount・不変条件
- サイドバーのアイコン等は欄で読み替える: extra が無く欄が1つだけのとき、お気に入りは star、エラーは err、最終再生は clock、追加日は add、タグが1つだけならドロップでそのタグを付ける（パターンは除く）。それ以外（extra があるときを含む）は funnel。空ならすべてのアイコン（ソートがランダムなら shuffle）。赤丸は「エラー あり」だけの条件（extra なし）
- 消すもの: pseudoTag.ts・splitSelectedTags・TagFilters・MAX_SELECTED_TAGS・buildEffectiveCondition・groupChipTag、condition.ts の旧ヘルパー（isBookmarkedOnly など。TASK-572.3 の検索条件版に置き換え）。擬似タグ @year と「＋絞り込み」の追加年の候補も消す（追加年で絞れるのは TASK-572.15 のモーダルから。グループ分けは使える）
- 今の編集のダイアログ（SmartFolderDialog.tsx）の条件の行を TASK-572.6 の chipText の文言と × にする
- ソートは { id, fixed: false } と null の読み替えだけ（引き継ぎ・固定は TASK-572.8）
- 検索語（トップバー）は parseKeyword で語の AND になる（`"耳かき 雨"` と囲めば今と同じ並びの検索）
- スキャン画面の新規・更新済みは空の条件で /api/library/works を呼ぶ
- 画面に見える変化: 検索語が語の AND に、「＋絞り込み」から追加年が消える、ダイアログの条件がチップの文言に
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 condition を読むコードとテストが client と server の route に残っていない（rg で確かめる）
- [x] #2 /smart-folders/:id/works・work-ids・groups の口、pseudoTag.ts、buildEffectiveCondition、@year の擬似タグが残っていない
- [x] #3 サイドバーのアイコン・件数・赤丸・ドロップ先が、欄1つの条件・extra を持つ条件・空の条件で上の規則どおりになることを単体テストで確かめる
- [x] #4 トップバーの検索で「耳かき 雨」が両方を含む作品に当たり、「"耳かき 雨"」が並びそのものに当たる
- [x] #5 編集のダイアログの条件の行がチップの文言で出て、× で外して保存できる
- [x] #6 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
削除したテストの行き先（旧口・擬似タグ・旧スキーマ・旧キャッシュ）
| 削除したテスト | 行き先 |
|---|---|
| server pseudoTag.test.ts（buildBuiltinPseudoTag / parseBuiltinPseudoTag / splitSelectedTags 計14本） | 擬似タグ自体を削除。@ 始まりタグの拒否は shared の normalizeTag 契約テストと client navigationUrl.test.ts（@year/… を拒否理由つきで落とす）が受ける |
| shared buildEffectiveCondition 2本・groupChipTag 系 | 関数ごと削除。定義+チップ+検索語の合成は client chipGuard.test.ts / worksSelection（workPatchInvalidation.test.ts）と shared tryNormalizeQuery のテスト |
| shared 旧 conditionSchema の「保存できる形/弾く/子100/畳み/重複落とし」5本 | 保存形が LibraryQuery になったため、shared libraryQuery.test.ts・normalizeQuery.test.ts（欄ごとの検証・extra の畳み・上限・一意化）が受ける |
| server smartFolders の queryFolderWorks/Groups・グループ値の検証・要求検証・scanRecord AND | 旧口ごと削除。server libraryRoutes.test.ts（POST /api/library/works|work-ids|groups の本文検証 400（3つの口とも・page/limit の範囲）・group の正規化・scanRecord と検索条件の AND）へ移した。読めない行 500 は real/smartFolderStorage.test.ts:132・176 にある |
| client api.test.ts getAllWorks/getSmartFolderWorks/getSmartFolderGroups 計7本 | api.test.ts の getAllWorks/getLibraryWorks/getLibraryWorkIds/getLibraryGroups（POST 本文の形・seed は random のときだけ） |
| client 「＋絞り込み」の候補・グループ分け一覧（FilterChipBand 系2本） | 候補は POST /library/groups の本文で確認（useGroupValuesQuery.test.ts）。追加年は groupBy の候補から外れ、FilterChipBand の段切替テストは「タグ」段へ書き換え |
| libraryNavigationActions 追加年擬似タグ3本 | 「タグは足した順に並ぶ」1本に統合（擬似タグの排他・末尾並べが消えたため） |
| libraryWorksPaging year 擬似タグ1本 / navigationUrl 擬似タグ4本 | navigationUrl は @ 始まりを警告つきで拒否する2本へ。ページングは本文の sort/seed/group のテストが残る |
| saveSearch @year 保存 / filterGroupChip 系 | 追加年のグループ値の保存は「added 欄に入れ、グループ分けを外す」1本に置換 |
| useGroupValuesQuery 「フォルダーだけ」「別フォルダー」2本 | 検索条件ベースの同趣旨2本に書き換え（placeholder は定義の検索条件が同じときだけ引き継ぐ） |
| client 保存後の「同じ ID の一覧キャッシュを捨てる/取り直す」6本 | キャッシュが本文で決まり ID 単位の無効化が不要になったため、allWorks/allGroups の根での無効化を確認する既存テストに集約 |
| libraryWorksCount「同じ ID で作り直す」1本 | 本文で決まるキーなので「同じ ID の古いキャッシュ」が起きない。意味が消えたため削除 |
| folderWorksParams「前後の空白」1本 | worksSelection の検索語テスト（語に分ける・引用符・空白だけは語なし）へ書き換え |
| libraryPresentation.test.ts の formatFilterChipLabel 3本（追加年の擬似タグを「追加年/値」に写す・実タグは変えない・未知の @ は変えない） | 関数ごと削除。擬似タグが無くなり、変換する対象がない |
| 旧 conditionSchema の extra 述語の未知キー拒否 | normalizeQuery.test.ts の「extra の述語の値は欄と同じ範囲で検証する」に3行足した（strictObject の未知キーを 400） |
| smartFolderEditing.test.ts「条件の行」4本（conditionRowText・withoutRootChild） | 関数ごと削除。行の文言は chipText（572.6）、外し方は queryChips.test.ts の removeChip |
| server libraryQuery.test.ts の isBookmarkedOnlyQuery・isHasErrorOnlyQuery・singleTagOfQuery | 関数ごと削除（本体から未使用）。形の判定は client folderShape.test.ts（extra を持つ条件を含む）に一本化 |
追加したテスト: folderShape.test.ts（アイコン・件数・赤丸・ドロップ先の元になる形）、chipGuard.test.ts（定義の除外と矛盾・80個超・語10超の失敗と検索語の AND/句）、queryChips.test.ts、SmartFolderDialogHost.test.tsx（チップを外して保存）
<!-- SECTION:NOTES:END -->
