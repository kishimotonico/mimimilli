# ADR-0048: 作品の UI 部品を widgets 層に置き、作品ページを feature に分ける

- ステータス: 承認
- 日付: 2026-12-06
- 関連: [ADR-0031](0031-app-route-navigation.md)（AppRoute）、[ADR-0041](0041-library-sidebar-shell-navigation.md)（サイドバー）、[ADR-0045](0045-work-multi-selection-context-menu-drop.md)（作品の複数選択・右クリック・ドロップ）、backlog TASK-561、doc-17

## 文脈

`features/library`（約120ファイル）が実質アプリのシェルだった。サイドバー、ナビゲーションの Provider、作品ページ、作品の行・タイル・右クリックメニュー・ドラッグ・選択・一括操作をすべて持っていた。feature 同士の import は禁止なので、予定しているプレイリスト・トラックリストの feature が作品の部品を使うには library に足すしかなく、library はさらに膨らむ。AppShell も `features/library` の内部 atom を読んでいた。

## 決定

- `shared ← entities ← widgets ← features ← app` の順で、上の層への import を禁止する。`widgets` と `features` は slice（直下のディレクトリ）同士の import も禁止する。FSD の widgets は features の上だが、このプロジェクトの `features` は画面単位（FSD の pages に近い）なので、widgets は features の下に置く
- `entities/work` には入れない。右クリックメニュー・一覧・ドラッグは player・file-system・navigation・トースト・元に戻すを組み合わせる約40ファイルの組み立て品で、entity に置くと2つ目の features になる。player → work の依存と逆向きの work → player も生じる
- `widgets/work-list`: 作品の行・タイル・グリッド・リスト・右クリックメニュー・ドラッグ元・一括操作（`WorkBulkActionsProvider`）・グリッドの表示設定。`widgets/work-detail`: 作品のカバー・再生・タグ・トラック・ブックマーク
- `features/work-page`: 作品ページの画面・編集フック・DLsite 連携。`features/library` からは作品ページを使わない
- 作品の選択は `entities/library` に置く。複数選択は route が持つ（ADR-0045）ので、どの一覧からも同じ atom を直接読める。Provider や scope の工場は作らない
- サイドバーのドロップ先（`useSidebarWorkDrop`・`WorkDropAction`）は library に残し、widgets が持つのはドラッグ元だけにする
- サイドバーは外枠（`shared/ui/sidebar/SidebarShell`・`SidebarScroll`）と節に分け、`app` が節と統計を渡して組み立てる。開閉の atom は `app/model` に置き、AppShell が feature の内部を読まない
- 作品のグリッドの表示設定（タイルの大きさ・敷き詰め形式）は widgets に置き、値一覧も含めてどの一覧でも共有する。localStorage の key は変えない

## 帰結

- 新しい feature が `features/library` に依存せず、作品の部品を使える
- 層の規則と oxlint の overrides は `scripts/layer-boundary-rules.mjs` を正に、層に依らない形で生成する
- `entities/library` が `entities/work` を参照する辺が増える。work から library は参照しない
- テストの import は、移動に合わせて一括で書き換えた。この ADR より前の ADR にある旧パスは書き換えない
