---
id: DRAFT-92
title: 検索の正本・デバウンス・条件スキーマの移行を、検索仕様の変更と一緒に決める
status: Draft
assignee: []
created_date: '2026-12-06 01:39'
labels:
  - library
  - server
  - search
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
根拠は backlog doc-17（全体レビュー 2026-12-06）。検索仕様の変更の設計で一緒に決めること。
- 検索語の正本: 生の q とデバウンス後の q を呼ぶ側ごとに使い分けている（workSelectionScopeKey は生、workIds はデバウンス後、useLibraryBookmarkMutation は独自にデバウンス）。一覧の集合を決める項目の列挙が3か所（folderWorksParams、値一覧の filter、workSelectionScopeKey）。デバウンス後の q を1か所で作り、key・選択のスコープ・値一覧の母集団・mutation はそれだけを受け取る形にする（doc-17 L7）
- デバウンスの反映が transition の外で、確定のたびに一覧が Suspense の fallback に替わる。旧一覧を薄く保つ isPending の経路に統一するか（L6）
- 値一覧の文脈検索はクライアントの toLowerCase().includes で、サーバーの検索と照合が別
- text は検索欄と保存済みスマートフォルダーの述語を兼ねる。意味を変えると保存条件の意味も変わる。分けるか
- 条件スキーマを変えると保存済みの行が1つ読めないだけで listSmartFolders が投げ、ライブラリ全体が止まり、案内は DELETE だけ。述語を変えるときの user DB のデータ移行を手順として決める（ADR-0040）
- RJ コードは json_extract の全件走査、DLsite の属性（サークル・声優など）は state_json の中だけ。検索・絞り込みに使うなら投影時に列か表へ
- title_sort_key を検索とソートで兼用している（ADR-0008）。正規化を変えるなら search_key を分けるか
- q は LibraryRoute にあり今のスマートフォルダーの中だけを検索する。全体検索にするなら route の置き場所
- トラック名も検索対象にするか（トラックリストとの関係）
<!-- SECTION:DESCRIPTION:END -->
