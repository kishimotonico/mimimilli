---
id: TASK-559
title: 作品一覧と Files のカラムで、変わっていない行を描き直さないようにする
status: Done
assignee: []
created_date: '2026-12-06 01:37'
updated_date: '2026-12-06 11:26'
labels:
  - library
  - files
  - perf
dependencies: []
priority: medium
ordinal: 711000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の L1・L2・L8・L9・L10・F2。works = pages.flatMap が描画ごとに新配列で（useLibraryQueries.ts:70）、justified 表示では選択・検索・isPending・再生状態の変化ごとに読み込み済み全件のレイアウト計算と virtualizer.measure() が走る。WorkGrid.tsx:121 の onFocusItem がインラインのため memo(WorkTile) が効かず、仮想行の範囲が変わるたびにマウント中の全タイルが描き直される。WorkListPane も同じ形で WorkRow は memo なし。buildGroupValueDisplayRows はメモ化なし、patchBookmarkedInQueryCache の items === page.items は常に偽（workPatchListCache.ts:22-28）、justified レイアウトは unknown の layoutRevision に詰めて型ガードで取り出している。Files の FileColumn は描画ごとに全件ソートし FileRow は memo なし（FileColumn.tsx:51）。直す前後で fixture large を React Profiler で計測する。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 fixture large の justified 表示で、作品の単一選択・再生開始・一時停止のときにレイアウト計算が走らない（前後の Profiler 計測を実装メモに残す）
- [x] #2 スクロールで仮想行の範囲が変わったとき、描き直されるのは新しく出たタイル・行だけになる（グリッドとリストの両方）
- [x] #3 お気に入りを1件切り替えたとき、その作品を含まないページのオブジェクトは同じ参照のまま残る
- [x] #4 値一覧の表示行は items・検索語・並びが変わらない限り組み直されない
- [x] #5 justified レイアウトが型付きのフィールドとして useVirtualGrid から返り、unknown からの型ガードが無くなる
- [x] #6 Files のカラムで矢印キーを1回押したとき、並べ替えは走らず、描き直される行は選択の前後の行だけになる
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
計測（vitest・fixture large 相当: 作品3000件・800x600・justified／正方形／リスト。CoverImg の描画回数と computeJustifiedLayout の呼び出し回数を数える。tests/unit/libraryWorksRenders.test.tsx、fileColumnRenders.test.tsx）
前→後
- justified のレイアウト計算（単一選択→Ctrl+クリックで複数選択→再生開始→一時停止の累計）: 2回（複数選択で2回）→0回
- justified で単一選択したときに描き直されるタイル: 38→2、再生開始: 38→1
- スクロールで仮想行の範囲が変わったとき、見えていたまま描き直されたタイル・行: 正方形 32/44→0、justified 38/52→0、リスト 11/25→1（Tab ストップが移る1行）
- Files で矢印キー1回（500件）: 並べ替え1回→0回、描き直された行 500→2（選択の前後）
原因と対処: works の flatMap を select に移して配列の参照をキャッシュ単位にした／onFocusItem を参照の変わらない onFocusWork にして useListKeyboardNav の callback を安定させた（WorkRow は memo＋id と作品を受ける共通の callback に）／再生中の表示は再生中の行・タイルにだけ渡した／FileColumn は sortEntries を useMemo、FileRow は memo＋entry を受ける共通の callback。TagCombobox の excluded の Set（doc-17 L8 の suggestions）は未対応
<!-- SECTION:NOTES:END -->
