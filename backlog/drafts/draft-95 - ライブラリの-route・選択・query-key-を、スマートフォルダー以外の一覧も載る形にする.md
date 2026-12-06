---
id: DRAFT-95
title: ライブラリの route・選択・query key を、スマートフォルダー以外の一覧も載る形にする
status: Draft
assignee: []
created_date: '2026-12-06 01:39'
labels:
  - library
  - architecture
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
根拠は backlog doc-17（全体レビュー 2026-12-06）。 プレイリスト・トラックリストを一覧として載せる前に決めること。
- LibraryRoute.folderId はスマートフォルダーの ID だけを想定し、不明な ID は resolveLibraryView.ts:64 の ?? all で黙って「すべて」になる。source の種類（smartFolder・playlist）を区別する形と URL の形を決め、resolveLibraryView が種類ごとの view を返すようにする。チップ・検索語・グループの値をプレイリストに効かせるか、手で並べた順を SortId にどう表すか
- トラックリストを新しい mode にするか、同じ条件の表示の種類（view の kind: tracks）にするか。後者なら条件・チップ・検索・サイドバーを使い回せる
- 選択が作品 ID の集合と ?work= に固定されている。トラックリストでは (workId, trackId) を選ぶので、キーの型を引数に取る形と URL との結びつきの差し替え
- queryKey: 同じ GET /smart-folders/all/works が smartFolderWorks・works total・works scanNewCount・scanRecord に分かれ、isWorkListQuery はキーの2番目が object かで判定する。無効化の処理は workCacheUpdates.ts に集まっているが、操作ごとの集合は手書き。プレイリストの中身・トラック一覧を足す前に、依存する事実（作品の投影・正本・定義・スキャン記録）ごとのキーの根と、meta のタグでの無効化にする案
- サイドバーの行へのドロップは条件の形から決めている（workDropActionOf）。プレイリストの行への追加は別の種類のドロップ先として足す
- features/library の切り出し（TASK-561）が先
<!-- SECTION:DESCRIPTION:END -->
