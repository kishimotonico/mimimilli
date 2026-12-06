---
id: TASK-559
title: 作品一覧と Files のカラムで、変わっていない行を描き直さないようにする
status: To Do
assignee: []
created_date: '2026-12-06 01:37'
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
- [ ] #1 fixture large の justified 表示で、作品の単一選択・再生開始・一時停止のときにレイアウト計算が走らない（前後の Profiler 計測を実装メモに残す）
- [ ] #2 スクロールで仮想行の範囲が変わったとき、描き直されるのは新しく出たタイル・行だけになる（グリッドとリストの両方）
- [ ] #3 お気に入りを1件切り替えたとき、その作品を含まないページのオブジェクトは同じ参照のまま残る
- [ ] #4 値一覧の表示行は items・検索語・並びが変わらない限り組み直されない
- [ ] #5 justified レイアウトが型付きのフィールドとして useVirtualGrid から返り、unknown からの型ガードが無くなる
- [ ] #6 Files のカラムで矢印キーを1回押したとき、並べ替えは走らず、描き直される行は選択の前後の行だけになる
<!-- AC:END -->
