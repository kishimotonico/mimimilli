---
id: TASK-547.1
title: 複数選択・右クリック・作品のドロップの ADR-0045 と design-system.md を書く
status: Done
assignee: []
created_date: '2026-12-04 10:49'
updated_date: '2026-12-04 11:03'
labels:
  - docs
dependencies: []
parent_task_id: TASK-547
ordinal: 686000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-8 の合意と TASK-547 の決定を ADR-0045 にする。選び方と選択の寿命、一括操作の入口を右クリックに一本化すること、アプリ全体でブラウザの右クリックメニューを止める方針、メニューは Ark UI（ADR-0043）の ContextTrigger で対象を開く前に確定すること、ドロップ先の決め方（条件がお気に入りだけ／タグ1つの付与だけのフォルダー）とドロップ中の見せ方、一括操作の取り消し方。ADR-0042 の帰結の「範囲に入れない」部分を本ADRで引き継ぐ。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docs/adr/0045-*.md に、選び方・選択の寿命・メニューの項目と対象の決め方・ブラウザの右クリックメニューを止める範囲・ドロップ先の条件・取り消し方が書かれている
- [x] #2 doc-8 の不採用案（詳細ペインの一括操作パネル、下部の操作バー、チェックボックス）が採らなかった案に理由付きで載っている
- [x] #3 design-system.md に選択中の作品の見た目、件数表示、コンテキストメニュー、ドロップ先のハイライトの見せ方が載っている
<!-- AC:END -->
