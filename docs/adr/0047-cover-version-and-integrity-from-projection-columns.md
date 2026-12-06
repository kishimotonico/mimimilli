# ADR-0047: 一覧・詳細はカバーの版と不整合を投影の列から読み、閲覧でファイルを見ない

- ステータス: 承認
- 日付: 2026-12-06
- 関連: [ADR-0025](0025-source-mutation-projection-read-separation.md)（正本・投影・閲覧の分離）、[ADR-0008](0008-persistence-topology-query-ownership-playback-ids.md)、backlog TASK-562

## 文脈

作品一覧の1行を作るたびに、カバーの実体を `realpath` と `stat` で確かめて版を導き、保存値の検証（Zod）を重ねていた。ページ分・値一覧の代表カバー・`work-ids` の全該当行・`listSummaries`（全件）のどれもが、行ごとに同期でファイルシステムを見ていた。さらに件数・統計は SQL で全作品を数える一方、items は読めない行を外すため、不整合の作品があると total と表示行数が食い違った。

## 決定

閲覧はファイルを見ない。カバーの版と、保存値が読めるかの判定は、投影を公開するときに catalog の列へ書く。

- `works.cover_source_size`・`cover_source_mtime_ms` は、寸法を測ったときのカバー元ファイルの `stat`（生の `mtimeMs`）。版は保存せず、この2列から `deriveCoverVersion` で導く。`cover_width`・`cover_height` と合わせた4列は全部 NULL か全部非 NULL（寸法は正の整数）で、DB の CHECK が守る
- `works.integrity_error` は、作品の保存値（works 行・tags・work_dlsite・user の work_states の列）が読めない理由。NULL なら読める
- 投影の列を書く経路（投影の公開・スキャン世代の公開・DLsite 状態の投影更新・総時間の同期）はすべて書いたあとに再検証する
- root に依存する `relativePathOfRow` は読み取り時だけの判定で、`integrity_error` に入らない。`physical_path` が root の外だと一覧の行は外れ、total と統計は数えたままになる。`work-ids` は一覧と同じくパスを読んで外す。root 変更時は `deleteWorksOutsideRoot` が消すので通常は起きない
- ブックマーク・最終再生などアプリからの user の書き込みでは再検証しない。型付きの値しか書かないので壊さない
- 外部で user DB を壊した直後は、スキャンか作品の読み直しまで `integrity_error` に反映されない。その間、一覧の読み取り時の除外と件数がずれる
- 検証する範囲は2通り。単作品・バッチの投影の公開時は、同じトランザクションで upsert と `markWorkError` をした作品だけを読み直して検証する。スキャン世代の公開時は全作品を検証する。起動時に一斉に検証しない（ADR-0025 のとおり、閲覧の経路が正本・投影を書き換えないため）
- 一覧・件数・統計・`work-ids`・値一覧の件数と代表カバー・行方不明の数は、`WORKS_QUERY_FROM` の JOIN 条件に `integrity_error IS NULL` を置いた同じ集合から出す。WHERE ではなく FROM に置くことで、作品を数える SQL が除外を忘れない
- 作品の配置の診断（`listFsWorkRefs`・`listDescendantWorkRefs`）は不整合の作品も含める

## 帰結

- 一覧・詳細・値一覧は1行あたりのファイルアクセスがなくなる。`work-ids` は DTO を組み立てない
- カバーを外部で消す・差し替えると、次のスキャンまで一覧と値一覧は旧版の URL を返す。`/media/cover` は live の `stat` で応答するため、消した場合は 404 になりクライアントがプレースホルダーを出す。ブラウザが `?v=` の immutable キャッシュを持っていれば、スキャンまで旧画像を表示する。アプリ内のカバー変更・DLsite 反映は投影を通るので即時に反映される
- スキャン完了のサムネイルキャッシュGCは、カバーの実体を見ず列の stat で残すものを決める。実体を解決できないことでは止めない
- 既存の catalog DB は、migration `0017_cover_source_and_integrity` が works を作り直し、`cover_width`・`cover_height` を NULL に戻す（新しい CHECK を満たすため）。起動時の移行処理は持たない。**移行後に通常のスキャンを1回実行する**。カバーのある作品が未計測（プレースホルダー）として再計測され、`integrity_error` も書かれる。増分スキャンで足りる
