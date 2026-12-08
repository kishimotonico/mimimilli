---
id: TASK-572.2
title: 日の区切りをサーバーのタイムゾーンにし、日付の述語を欄の値と1対1にする
status: Done
assignee: []
created_date: '2026-12-07 09:32'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - server
  - shared
dependencies:
  - TASK-572.1
parent_task_id: TASK-572
priority: high
ordinal: 726000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.1。

日の区切りをサーバーのタイムゾーンにし、日付の述語を欄の値と1対1にする。

- 評価の文脈 `EvalContext`（server/src/adapter/condition.ts、今は now だけ）に `timeZone` を足す。起動時に1回 `Intl.DateTimeFormat().resolvedOptions().timeZone` を読む（TZ 環境変数があればそれが優先されるのは Bun のまま）。読んだ名前で `new Intl.DateTimeFormat("en-US", { timeZone })` が作れなければ（空・undefined・ICU が知らない名前）UTC を使い、起動ログに1回だけ警告を出す。止めない
- server の core に `localDayStartUtc(date: "YYYY-MM-DD", timeZone): number` を置く。日付ライブラリは足さず、`Intl.DateTimeFormat(…, { timeZone, hourCycle: "h23", year, month, day, hour, minute, second }).formatToParts` で壁時計を読む。(1) その日の 0:00 を UTC とみなした t0、(2) t0 のオフセット o1 と t0 - o1 のオフセット o2 から候補 c1 = t0 - o1・c2 = t0 - o2、(3) 壁時計がその日の 0:00 に戻る候補を採る。どちらも戻らなければ（0:00 が無い日）遅いほう、両方戻れば（0:00 が2回）早いほう
- 日付の述語を置き換える（互換は持たない）: `added{withinDays}` → `added{op: "within" | "before", days}`、`played{withinDays?}` → `played`（日付がある）と `played{op: "within" | "before", days}`。新しく `addedRange{from?, to?}`・`playedRange{from?, to?}`（YYYY-MM-DD、両端を含む、片方は省ける）。「以内」は `>= cutoff`、「より前」は `< cutoff`（cutoff は基準時刻から N×24 時間前。NULL は比較で自然に外れるので「最終再生 30日より前」は一度も再生していない作品を含まない）。範囲は始めの日の 0:00 以上、終わりの日の翌日 0:00 未満。日付は評価のはじめに1回だけ UTC の時刻の境に直し、core と SQL は直した時刻を比べるだけにする
- 追加年 `addedYear` を UTC の年の切り出し（core の work.addedAt.slice(0, 4)）から、タイムゾーンの1月1日 0:00 以上・翌年1月1日 0:00 未満に改める。追加年のグループ分け（core の groupValues.ts、SQL の workQueryRepository.ts の substr(added_at, 1, 4)）も同じ境にする。境の一覧はライブラリの最古の追加日の年から最新の追加日の年まで作り（未来の日付も取りこぼさない）、SQL は `CASE WHEN added_at >= ? THEN '2026' WHEN … END`
- テンプレート（shared/src/smartFolderTemplates.ts）と client/src/features/library/model/smartFolderEditing.ts の文言・テストを新しい日付の述語へ直す
- 統合ブランチの途中は、保存済みの古い日付の述語を読めないので実データの DB で開けない（TASK-572.5 の migration で解ける）。検証は fixture で行う
- 画面に見える変化: 追加年が日本時間の元日 0〜9 時を前の年に入れなくなる
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 localDayStartUtc の単体テストが America/New_York・America/Santiago・America/Havana・Europe/London・Asia/Tokyo で、夏時間の切り替えの日（0:00 が無い日と2回ある日）を含めて通る
- [x] #2 タイムゾーン名が取れないときは UTC で動き、起動ログに警告が1回だけ出ることをテストで確かめる
- [x] #3 core と SQL の契約テストで、added・played の within・before と addedRange・playedRange（始めの日の 0:00 ちょうど・終わりの日の 23:59:59.999・片方だけの範囲）が同じ結果になる。契約テストは EvalContext.timeZone を明示して渡す
- [x] #4 played before が一度も再生していない作品を含まないことを契約テストで確かめる
- [x] #5 日本時間の1月1日 0:30 に追加した作品が、追加年の述語とグループ分けの両方でその年に入り、値一覧の年の件数とその年を選んだ作品一覧が core と SQL で一致する
- [x] #6 withinDays の述語がコード・テスト・テンプレートに残っていない
- [x] #7 pnpm check と pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
localDayStartUtc の候補の作り方は説明の (2) から変更した。t0 のオフセットでは UTC より東で 0:00 が2回ある日（Asia/Amman 2021-10-29 など）に2回目を返すため、候補を offset(t0 - 1日) と offset(t0 + 1日) から作る。0:00 に戻るもののうち早いほう、どちらも戻らなければ遅いほう。全ゾーン 2015〜2026 の総当たりで確かめる。
<!-- SECTION:NOTES:END -->
