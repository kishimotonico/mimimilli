---
id: TASK-478.1
title: Windows で server のテストの一時ディレクトリ削除が SQLite のファイルを開いたままで EBUSY になるのを直す
status: Done
assignee:
  - '@claude'
created_date: '2026-12-05 17:37'
updated_date: '2026-12-05 21:27'
labels:
  - ci
  - test
  - windows
dependencies: []
parent_task_id: TASK-478
priority: high
ordinal: 701000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI run 47547636552 の check-and-test-windows で、server のテスト 71 errors のほぼ全部が EBUSY: resource busy or locked, rm '...\Temp\mimimilli-*'（server/tests/helpers/testDirectory.ts:19 の runClosersSafely）。fail になったのは scanCandidatesDlsiteContract の real 13件、dlsite.test.ts:1367、dbSeparation.test.ts:99（catalog.close() のあと最初の real adapter が同じ DB を開いたまま rmSync）など約15件。Linux は開いたままでも unlink できるので顕在化していなかった。bun:sqlite の close() がハンドルを閉じ切れていないのか、テストの後片付けの順序かは未切り分け。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Windows 上で openDb→close→削除の最小実験と計装で、EBUSY の原因（close の漏れ／閉じる順序）が証拠付きで実装メモにある
- [x] #2 原因に応じてアプリの close かテストの後片付けの順序を直し、削除の再試行で隠していない
- [x] #3 Windows の CI で server のテストに EBUSY が出ない
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows 実験 run 47559848849 / 47560479839（zzWinProbe、一時）: journal/WAL・query().all()・ATTACH・openDb のみは close 後に rm OK。prepare().all() を finalize せず close すると EBUSY（条件D）。openDb + drizzle select + close も EBUSY（L）、close 前後に Bun.gc(true) すると OK（L2/L3）、prepare を WeakRef で追跡し close 前に finalize すれば OK（V2）。close(true) は 'database is locked' を投げる。原因: drizzle-orm 0.45.2 bun-sqlite の session が query ごとに client.prepare() して finalize しない。bun:sqlite の close() は未 finalize があると黙って閉じ切らない

478.3: 既定の sharp は path 入力を開いたまま保持し、Windows で元画像の上書きが unable to open for write（S1/S5）。削除は可。sharp.cache(false)・cache({files:0})・バッファ入力は上書き可。thumbnailCache に sharp.cache({files:0}) を入れた run 47560479839 で thumbnail 系は fail 0

最終原因: (1) drizzle-orm bun-sqlite が query ごとに prepare() して finalize しない。Bun 1.3.14 は close() が未 finalize を閉じない。Bun 1.4.5 は close(true) で finalize して閉じる（Windows の plain close() は閉じ切らない）ので Db.close・DlsiteCache.close を close(true) にした。(2) 1.4 でテストランナーの t.after が FIFO、node:test 本体内の afterAll で await を含む後片付けが完了しない、describe 内の bun:test beforeAll が動かない、が判明し、testDirectory をテスト単位の afterEach フック（preload）にした。(3) 'bun' 名で spawn すると Windows ではシムしか kill できず本物の bun.exe が DB を掴み続けるため process.execPath にした（run 47567869962 と 47568393242 のプローブで比較: bun は2秒後も EBUSY、execPath は OK）。(4) scanWorker: terminateScanWorkers が Worker の close を待つ。最終 run 47568393242: Windows 1437 pass 0 fail

最終レビューの不採用: Codex P2（test.concurrent で他テストのディレクトリを消す）は、リポジトリが test.concurrent を使わず --parallel もファイル単位のプロセス分離でファイル内は直列のため、モジュール変数の一覧で競合しない。Fable 検討3（shared 契約の全ケースが 120 秒）は Bun 1.4 の制約の帰結で、ハング検出が遅くなるだけ。db.ts の起動失敗経路の plain close は、起動失敗で終わる経路で元の例外を潰さないため
<!-- SECTION:NOTES:END -->
