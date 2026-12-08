---
id: TASK-572.8
title: ソートを引き継ぎにし、ビューごとの既定と固定を持てるようにする
status: Done
assignee: []
created_date: '2026-12-07 09:35'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - client
dependencies:
  - TASK-572.7
parent_task_id: TASK-572
priority: medium
ordinal: 732000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.7。

ソートは引き継ぐのが基本で、ビューは既定のソートと固定を持てる。

規則:
- ビューを移っても今のソートのまま開く。既定のソートを持つビューを開くと今のソートがその既定に変わり、以後はそれが引き継がれる
- 固定のビューではソートを変えられず、そのソートは次のビューへ渡さない。固定はどのビューにも付けられる
- 引き継ぐのは、ビューへ入る直前に見ていた作品一覧のソート。値一覧・固定のビュー（ランダム）を通っても前の作品一覧のソートが渡る。ランダムや最近再生を選んでいたらそのまま渡し、ランダムは入り直すとき新しい seed
- 最後に使ったソート（作品一覧で効いていた固定でないソート）を localStorage に持つ（DB には置かない）。起動直後や URL を直接開いたときの carriedSort の初期値にし、無ければ INITIAL_SORT（added-desc）
- 値一覧の値のソート（groupSort）は今のまま引き継がない
- 既定のビューの初期値: 最近追加は既定 追加日の新しい順、最近再生は既定 最近再生、シリーズ別は既定 タイトル昇順、ランダムは固定 ランダム、ほか（すべてを含む）は既定なし。今の「『すべて』と同じ」（sort: null）は「既定なし（引き継ぐ）」に置き換える

解決（resolveLibraryView）:
```
sort       = folder.sort?.fixed ? folder.sort.id
           : route.sort ?? folder.sort?.id ?? route.carriedSort ?? INITIAL_SORT
sortFixed  = folder.sort?.fixed ?? false
deviates   = !sortFixed && route.sort !== null && route.sort !== folder.sort?.id
canSaveSortAsDefault = !sortFixed && (folder.sort === null || deviates)
carryOut   = 作品一覧で固定でなければ sort。固定・値一覧なら route.carriedSort
```
route.sort（このページで選んだソート、入り直しで捨てる）と route.carriedSort（入るときに決める）は URL に出さず、履歴エントリーの状態に書く（appRoute.ts）。戻る・進む・再読み込みでその時のソートに戻る。

ソートのボタンとメニュー:
- ボタンに今のソートの名前（「追加日 ↓」「タイトル ↑」「最近再生」「ランダム」）。固定は鍵の印。deviates のときチップと同じ --acc の点（引き継いだソートには付けない）。値一覧では値のソートの名前（「件数 ↓」「名前 ↑」「年 ↓」）
- 既定を持つビュー: 9種。このページで変えたときだけ「このソートを既定にする」
- 既定なしのビュー: 9種と、常に「このソートを既定にする」
- 固定のビュー: 9種を選べなくし、末尾に「ソートは固定されています」。「並べ直す」は使える
- 今と同じソートを選んだら route を書かない（setLibrarySort の比較先を解決済みのソートにする）
- ソートだけを変えても保存の操作は出さない

今の編集のダイアログにソートの欄を足す: 「既定なし」と9種のセレクト。ソートを選んでいるときだけ「このソートで固定する」。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 「すべて」をタイトル順で見て「最近追加」を開くと追加日順、続けて「お気に入り」を開くと追加日順のまま、ランダムを通っても前のソートが渡ることを遷移の単体テストで確かめる
- [x] #2 固定のビューではメニューの9種が選べず「ソートは固定されています」が出て、そのソートが次のビューへ渡らない
- [x] #3 最後に使ったソートが localStorage に残り、再読み込みや URL を直接開いたときの引き継ぎの初期値になる
- [x] #4 ソートのボタンに名前が出て、このページで既定と違うソートを選んだときだけ点が付く
- [x] #5 編集のダイアログでどのビューにもソートの既定と固定を設定でき、開き直すと効いている
- [x] #6 ソートだけを変えたときに保存の操作が出ない
- [x] #7 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->















## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
LibrarySortMenu の「既定にする」と saveSearch は今 sort を {id, fixed: false} 固定で送るので、固定のビュー（ランダム）で既定を変えると固定が外れる。固定のビューではソートを変えられない仕様に合わせ、既定の変更で fixed を保つ（または操作自体を出さない）ことをこのタスクで扱う。
<!-- SECTION:NOTES:END -->
