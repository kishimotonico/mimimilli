---
id: TASK-478
title: CIに失敗時の証跡保存・タイムアウト・ビルド・Windowsジョブを加える
status: In Progress
assignee:
  - '@claude'
created_date: '2026-10-02 11:40'
updated_date: '2026-12-05 17:38'
labels:
  - ci
  - test
dependencies: []
priority: medium
ordinal: 536000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-10-02の点検でCI（.github/workflows）の不足が見つかった: smoke失敗時のplaywright report/traceをuploadしていない、timeout-minutesとconcurrency未設定、vite buildがどこでも走らない、Windowsネイティブ動作は恒久要件なのにWindowsジョブが無くTASK-345のEBUSY系を検出できない、rootのpackage.jsonにpackageManagerが無い。あわせて死んだ設定: scripts/spike/bun-distribution（node_modulesだけ）、client/package.jsonのdev:real（devと同一）、smokeの test.skip(project !== desktop-chromium) 3件（projectが1つで常にno-op）、.oxlintrc.jsonのreact.versionハードコード、oxlintがscriptsとserver/benchを対象外。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 smoke失敗時にreportとtraceがartifactとして保存される
- [x] #2 各ジョブにtimeout-minutesが設定され、同一ブランチの古い実行がconcurrencyで取り消される
- [x] #3 CIでclientのプロダクションビルドが実行される
- [x] #4 Windowsランナーでpnpm check && pnpm test が実行される
- [x] #5 rootにpackageManagerが宣言されている
- [x] #6 列挙した死んだ設定・常にno-opのskipが取り除かれ、oxlintがscriptsとserver/benchも対象にする
- [ ] #7 Windowsジョブでserverのreal-testsが並列実行され、temp・DB削除のEBUSYなしで通る（TASK-345で残っていたWindows実機確認をここで担う）
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-10-02構造点検（doc-6・doc-7）より: Windowsジョブ（AC#4）では、POSIX前提のテスト（rootReconfigurationContract・scannerUnreadable・workUnregisterのchmodSync(0o000)、staticServeのsymlinkSync）はプラットフォーム条件付きのskipに理由を添えて整理する。smokeのWindows対応（fixtures.tsの spawn("pnpm") や負PIDのkillGroup）は効果に比べて範囲が大きいので対象外とし、smokeはLinuxのCIのみでよい（doc-7 tool-1）。本番ビルド（AC#3）は点検でも確認済み（doc-7 tool-2）。

2026-10-08 Windowsジョブ（check-and-test-windows）を追加し、POSIX前提のテスト（chmod 000・symlink）にwin32 skipを理由付きで入れた。AC#4・#7はpush後のCIで確認が必要なため未チェック。初回が落ちたら scripts/*.test.mjs のパス区切り依存をまず疑う。

2026-12-03 保留にして To Do へ戻した。10/8 に Windows ジョブを入れたあと、AC#4・#7 は push 後の CI 待ちのまま止まっていた。その後の CI は 10/7 を最後に失敗が続いている（check-and-test-windows の pnpm check && pnpm test と、smoke の Install Playwright Chromium）。普段はローカルの pnpm check && pnpm test と smoke で確認しているので、急がない。再開するときは、まずこの2つの失敗の原因を確かめる。

2026-12-06 CI ログ調査（run 47454441021）: Windows ジョブは 10/8 の追加以来一度も通っていない。pnpm check の先頭 node --test scripts/*.test.mjs で3件（scripts/check-layer-boundaries.test.mjs:169,184、scripts/oxlint-plugins.test.mjs:44）が actual 'undefined\nundefined' で落ち、以降の check と pnpm test は Windows で未実行。両ファイル:30 の spawnSync("pnpm", ...) が Windows で pnpm.cmd を shell なしで起動できず失敗していると推測（実機未再現）。smoke の Playwright インストール失敗は Ubuntu 26.04 への切り替えが原因で、TASK-553 で扱う。

2026-12-06 実装担当: 修正 8d3717b2（task-478）。scripts/lib/runOxlint.mjs で process.execPath + oxlint/bin/oxlint（JSエントリ）を直接起動。cross-spawn より余計な層が無く、.cmd 解決も不要なため。result.error があれば起動失敗として throw。
Windows で壊れうる箇所の洗い出し（未修正・smoke除外）:
- [壊れうる] scripts/check-layer-boundaries.test.mjs:171,205 oxlint の unix 出力は Windows ではパスが C:\...\client\src\... になる見込みで、/ 区切りの正規表現（client/src/...:）が不一致になる。oxlint 起動修正後に初めて露見する可能性が高い
- [壊れうる] scripts/check-layer-boundaries.mjs:54 formatViolation が path.relative で出力（Windows は \ 区切り）。テストが / 区切りの file を期待するなら不一致（check-layer-boundaries.test.mjs:109付近のprobe経路）
- [壊れうる] .gitattributes が無い。Windows の checkout が autocrlf で CRLF になると fmt:check（oxfmt、既定LF）が落ちる可能性。.oxfmtrc.json に endOfLine 指定も無い
- [壊れうる] server/tests/real/dbBackup.test.ts:138-146 Bun.spawn(["bun",...]) と proc.kill(9)。bun は PATH にあれば Windows でも起動するが、kill(9) の挙動（強制終了）は Windows で要確認
- [壊れうる] server/tests/transport/shutdown.test.ts:281 Bun.spawn cmd ["bun", indexPath]。同上（bun.exe はシェル不要なので起動は問題なしの見立て）
- [問題なし] server/tests/helpers/testDirectory.test.ts:110 Bun.spawnSync([process.execPath,...])。execPath 起動で可。:106 relative() に ./ を前置するが Windows では ./ + 相対(\) になりbunが解釈できるか要確認なので「壊れうる」寄り
- [問題なし] scripts/lib/devRealEnv.ts:17 spawnSync("git") は git.exe のため shell 不要。scripts/dev-client.mjs:15 execFileSync("portless") は dev用で check/test 対象外（portless は .cmd なので dev では壊れうる）
- [問題なし] scripts/lib/spawnAndForward.mjs は cross-spawn 経由
- [問題なし] server/tests/staticServe.test.ts:97、server/tests/real/dlsiteCache.test.ts:431 の symlink は win32 で skip 済み。chmod 系 server/tests/rootReconfigurationContract.test.ts:135、scanDiagnosticsContract.test.ts:206、real/workUnregister.test.ts:31 も skip 済み。real/coverContainment.test.ts:15 FIFO、dlsiteCoverStaging.test.ts:293 も win32 で skip
- [壊れうる] server/tests/real/workUnregister.test.ts:230-242,579-580 chmodSync を直接呼ぶ箇所が skip 対象に入っているか未確認（:31 の skip 条件が全テストに掛かるか要確認）
- [壊れうる] server/tests/startupLog.test.ts:12 `${logDir}/server-...` 、server/tests/real/dataRoot.test.ts:8-14 は platform=linux 固定なので path.posix 想定で問題なしの見立てだが、startupLog.test.ts:8,12 は実 platform の resolveDataPaths 結果に / を連結するため Windows では不一致の可能性
- [問題なし] server/tests/serverConfig.test.ts:33,48 と logger.test.ts の /tmp/... は文字列比較のみで実FSに触れない
- [問題なし] fixture adapter の split("/") は仮想パスで OS 非依存。client の split("/") もURL・仮想パス。shared/src/media.ts:19 も論理パス
- [問題なし] server/src/dbCli.ts:30 spawnSync("sqlite3") は check/test 経路外
- [参考] package.json の scripts は pnpm 経由のためシェル依存なし（run-p、cross-env 使用）

2026-12-06 .gitattributes（* text=auto eol=lf）を追加。Windows の別PCで core.autocrlf=true の場合、既存ファイルは CRLF のまま残り、pull で更新されたものだけ LF になって混在する。揃える手順（作業ツリーがクリーンな状態で1回）: git rm --cached -r -q . のあと git reset --hard（PowerShell・WSL 共通）。再 clone でもよい。autocrlf が false か input なら不要。Fable の最終レビューで、次に CI で落ちうる候補: .oxlintrc.json の overrides の glob が Windows の別ドライブ・\ 区切りの絶対パス（os.tmpdir の probe）に当たるか、server/tests/helpers/testDirectory.test.ts:110 の ./${relative()}、dbBackup.test.ts:138-147 の kill(9) 直後の EBUSY、shutdown.test.ts:281 のシグナル終了。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
smoke 失敗時の report/trace 保存、全ジョブの timeout-minutes と concurrency、client ビルド、Windows ジョブ、packageManager、死んだ設定の整理を実装し 17736da3 で master へマージ。AC#4・#7（Windows ジョブの実行）は push 後の CI で確認するまで In Progress のまま。
<!-- SECTION:FINAL_SUMMARY:END -->
