---
id: TASK-572.7
title: client を検索条件の口へ切り替え、旧口・旧スキーマ・擬似タグを消す
status: To Do
assignee: []
created_date: '2026-12-07 09:34'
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
- [ ] #1 condition を読むコードとテストが client と server の route に残っていない（rg で確かめる）
- [ ] #2 /smart-folders/:id/works・work-ids・groups の口、pseudoTag.ts、buildEffectiveCondition、@year の擬似タグが残っていない
- [ ] #3 サイドバーのアイコン・件数・赤丸・ドロップ先が、欄1つの条件・extra を持つ条件・空の条件で上の規則どおりになることを単体テストで確かめる
- [ ] #4 トップバーの検索で「耳かき 雨」が両方を含む作品に当たり、「"耳かき 雨"」が並びそのものに当たる
- [ ] #5 編集のダイアログの条件の行がチップの文言で出て、× で外して保存できる
- [ ] #6 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->
