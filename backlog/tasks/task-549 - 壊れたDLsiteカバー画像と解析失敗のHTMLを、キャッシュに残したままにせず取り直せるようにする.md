---
id: TASK-549
title: 壊れたDLsiteカバー画像と解析失敗のHTMLを、キャッシュに残したままにせず取り直せるようにする
status: To Do
assignee: []
created_date: '2026-12-04 20:22'
labels:
  - dlsite
  - bug
dependencies: []
priority: medium
ordinal: 697000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
DLsite キャッシュに残った『済み』の記録が、使えない中身のまま直らない問題が2つある。(1) カバー画像: server/src/adapters/real/dlsiteCache.ts の putCover は Content-Type と空でないことしか確かめず、画像として読めない本体も保存する。保存されると候補は cover.state=cached になって取得対象に入らず、dlsiteFetch.ts の fetchCoverImage はキャッシュに当たると force でも取り直さない。追加・適用では dlsiteCoverStaging.ts が unreadable として黙って読み飛ばす。DLsite がカバー画像を差し替えた場合も同じ URL のキャッシュは更新されない。(2) 解析失敗: server/src/adapters/real/dlsiteProductResolve.ts は snapshot が parse_error のとき、保存済み HTML を現行のパーサーで読み直さず失敗を返す。成功した snapshot はパーサー版が違えば通信せず読み直す（TASK-534 AC#3）ので、方針が食い違っている。方針: カバーは保存時に、追加・適用で使うのと同じ読み取りで画像として読めるかを確かめ、読めなければ取得失敗として記録する。force の取得はカバーもキャッシュを使わず取り直す。parse_error も、記録したパーサー版が現行と違えば通信せずに読み直す。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 画像として読めないカバーの本体は、カバーキャッシュに保存されず、取得失敗として記録される。画像かどうかの判定は、追加・適用で使う読み取りと同じものを使う
- [ ] #2 force を指定した取得では、カバー画像がキャッシュにあっても取り直して置き換える。force でない取得はこれまでどおりキャッシュを使う
- [ ] #3 parse_error の snapshot は、記録したパーサー版が現行と違えば保存済みの HTML を通信せずに読み直し、読めれば成功の結果になる
- [ ] #4 上の3点を server のテストで押さえる
- [ ] #5 pnpm check && pnpm test が通る
<!-- AC:END -->
