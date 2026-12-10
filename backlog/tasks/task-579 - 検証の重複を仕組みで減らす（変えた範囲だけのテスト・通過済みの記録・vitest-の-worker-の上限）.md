---
id: TASK-579
title: 検証の重複を仕組みで減らす（変えた範囲だけのテスト・通過済みの記録・vitest の worker の上限）
status: Done
assignee: []
created_date: '2026-12-09 07:21'
updated_date: '2026-12-10 15:05'
labels:
  - test
  - tooling
dependencies: []
priority: medium
ordinal: 746000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-572 では、担当たちがフルの pnpm test を数十回流していた。直しのたびに、実装担当・検証担当・統括の依頼で、同じコミットを重ねて流していた。負荷が高いとフルの test は71秒から601秒に延びる。vitest は worker の上限が無く、フル1回で12コアが埋まる。「変えた範囲だけ」「フルは集約の直前に1回」は決まりとしては効かなかったので、スクリプトで支える。通過済みの記録の作り（Codex の助言）: 初版は、未コミット・未追跡の変更が無いクリーンなツリーだけで使う（HEAD のツリーは作業中の変更を表さないため）。キーはツリーのハッシュ・実行したコマンド・実行環境（Bun やブラウザの版）。記録するのは成功だけ。同時に始まったときは、キーごとのロックを取ってからもう一度記録を見る。記録は worktree の外の共有の場所に置く。安定性を測るときのために、記録を使わずに流す手段を用意する。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 変えたファイル（base との差分と未コミットの変更）に関係する client と server のテストだけを流すスクリプト（例: pnpm test:related）がある。共有の設定など、範囲を絞れない変更のときは対象一式を流す
- [x] #2 フルの test と smoke は、未コミット・未追跡の変更が無いツリーで同じコマンドと同じ実行環境ですでに通っていれば、流さずに通過済みと出す。記録を使わずに流す手段もある
- [x] #3 同じキーで同時に始まったとき、片方が終わるのを待ってから記録を見直し、重ねて流さない
- [x] #4 vitest の worker の数に上限があり、フルの test 1回でホストの全コアを使い切らない。上限の値の根拠（実測）が実装メモにある
- [x] #5 docs（HANDOFF.md など）に、担当が使う検証のコマンドとして、これらの使い分けが書いてある
- [x] #6 pnpm check・pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
設計: pnpm test / test:smoke を scripts/verify.mjs 経由の記録付きに置き換え（生のコマンドは test:run / test:smoke:run）。キー=sha256(tree, コマンド名, 環境{node,bun,platform,chromium(smoke),MIMIMILLI_*})。記録=<git common dir>/mimimilli-verify/<key>.json（成功のみ）。ロック=キーから決めた固定ポート(23500+400)のbind（OSが解放、Windows可）。順序=キーのロック→記録→(smokeはglobalSetupのsmokeロック)。引数付き・dirtyは記録を使わない。--force は記録を見ずロックも取らず、成功なら記録。related: client=vitest related、server=bun testにrelated無しのためimport逆引き(scripts/lib/relatedTests.mjs)で選ぶ。--base 既定はmasterとのmerge-base。設定・lock・SQL等は全件。worker上限は仮: コア数の半分(client/vitest.config.ts)。実測は統括の合図待ち。

worker上限の実測(12コア, client の vitest 単体, 全2257件, 各2回, 秒 / CPU平均 / CPUピーク): N=2 173,149 / 52,38 / 100,99(*) ; N=3 148,96 / 70,35 / 100,44(*初回は外部負荷) ; N=4 79,78 / 45,44 / 52,49 ; N=6 82(*),66 / 75,65 / 100,72 ; N=8 58,58 / 79,79 / 84,85 ; N=12 54,75 / 93,96 / 98,100。(*)は他プロセスの負荷が重なった回(開始時load約4〜5)。N=8以上は頭打ちで、12は8より速くならず(54〜75秒)全コアを埋める。結論: コア数の2/3(12コアで8)に比例式で設定(Math.max(2, floor(cores*2/3)))。固定値でなく比例にしたのはコア数の違う実機(Windows等)でも全コアを埋めないため。決めた値で test:run (server+client同時)は78秒、CPU平均86%/ピーク98%、2257+1586件通過。

記録経路の実機確認: pnpm test 1回目=全件流れ記録、再実行=「通過済み: test（tree …）（時刻、76秒）。流しません。」(0.7秒)。smoke 全件(136件3.1分)通過後の再実行も同様に通過済み。spec指定(saveSearch)は9件だけ流れ記録は増えない。smoke初回は3件失敗(chipEditor, library 2件)、負荷が高い時間帯でその後の再実行では全通過、原因は未調査。失敗は記録されない。

レビュー対応(統合ブランチ feat/verification-efficiency): server の related は自作 import グラフをやめ、効く変更があれば server 全件(Worker・spawn・readFileSync・preload 経由の依存を追えず偽陰性だったため)。client は vitest related、ts/tsx 以外・設定・setup・消えたファイルは client 全件。「効くパス」の定義は scripts/lib/testScope.mjs の1か所(test:related の分類、記録のキー、クリーン判定で共用)。キー=効くパスだけの HEAD の内容(git ls-tree -r のハッシュ)+コマンド+環境(Node、platform、TZ/LANG/NODE_OPTIONS/CI、.env* の内容、MIMIMILLI_*、smoke は Chromium)。bun はlockfile で決まるのでキーから外した。キーごとのポートロックは廃止し、検証のロック(23418)1つでフルの test/smoke を直列化(順序: 検証のロック→記録→流す→中で smoke のロック23417)。smokeLock.ts は portLock.mjs を使う形に寄せた。CI は test:run / test:smoke:run を直接呼ぶ。--force も検証のロックを取り、失敗したらそのキーの記録を消す。記録の書き込み失敗は警告のみ。変更パスは -z で取得。

最終レビュー対応: smoke専用は spec(*.smoke.spec.ts)・harness・smoke-support のみ。smoke の支え(networkChange.ts等)は unit が import するので test にも効き、test:related は client related に渡す。scripts/lib/** は test・smoke 両方のキーに入る(直下の起動スクリプトと*.test.mjsは無視。scripts/lib の ts→server 全件、mjs→流さない)。node_modules/.pnpm/lock.yaml は pnpm 11 でもメイン・worktree 両方で存在し pnpm-lock.yaml と完全一致を確認、改行を正規化した完全一致で比べ、不一致・不在なら記録を使わず理由を出す。--ui/PWTEST_WATCH 判定は scripts/lib/smokeSession.mjs に出して verify と globalSetup で共用。runCommand は {code, interrupted} を返し、--force は中断では記録を消さない。
<!-- SECTION:NOTES:END -->
