# ADR-0046: DLsiteの解析結果を成功・失敗とも1テーブルに持つ

- ステータス: 承認
- 日付: 2026-12-05
- 関連: [ADR-0003](0003-no-db-migrations.md)（DBに移行処理を持たない方針）、[../dlsite.md](../dlsite.md)（キャッシュの構成）、backlog TASK-549

## 文脈

`dlsite-cache.sqlite` の `dlsite_parsed_products` は成功した解析結果だけを持ち、解析失敗（`parse_error`）の snapshot は、どのパーサー版で失敗したか分からなかった。そのため版を上げても `parse_error` の snapshot は読み直されず、TTL（1時間）が切れるまで失敗のままだった。成功した snapshot は版が違えば通信せず読み直すので、方針が食い違っていた。

## 決定

- `dlsite_parsed_products.info_json` を NULL 可にし、NULL を解析失敗とする。行は snapshot の `content_fetched_at` とパーサー版で照合し、1行で成功か失敗かが決まる
- 失敗用の別テーブルは作らない
- snapshot の `outcome` は解析結果から導き、呼び出し側からは渡さない。読み直して結果が変わったときは、`outcome` を解析結果の行と同じトランザクションで更新する
- `content_expires_at` は、現在の期限と「取得時刻 + 新しい `outcome` の TTL」の大きいほうにし、延ばすだけで縮めない。パーサーが退行して `ok` の snapshot が読めなくなっても、HTML を失効させない。次の版で読めれば通信せずに `ok` へ戻る

## 帰結

- 解析失敗も、記録した版が現行と違えば通信せずに読み直される
- 既存のキャッシュDBの `dlsite_parsed_products` は `info_json TEXT NOT NULL` のままで、`CREATE TABLE IF NOT EXISTS` では制約が変わらない。移行処理は持たず、次の手動手順でテーブルを作り直す。解析結果はHTML snapshotから再構築されるので、失われるものはない（HTML・カバーのキャッシュは消えない）

サーバーを止めてから実行する。次は既定のパスでの例で、`MIMIMILLI_DLSITE_CACHE_DB` を指定している場合はそのファイルを指す。

```sh
# Linux
sqlite3 "${XDG_DATA_HOME:-$HOME/.local/share}/mimimilli/db/dlsite-cache.sqlite" "DROP TABLE dlsite_parsed_products;"
# Windows、cmd
sqlite3 "%LOCALAPPDATA%\mimimilli\db\dlsite-cache.sqlite" "DROP TABLE dlsite_parsed_products;"
```

サーバーを起動し直すと、新しい定義でテーブルが作られる。解析結果は次に読まれたときにHTMLから1回だけ解析して書き戻される。DROP する前に起動すると、解析失敗を保存する経路が NOT NULL 制約のエラーになる（成功の保存は動く）。
