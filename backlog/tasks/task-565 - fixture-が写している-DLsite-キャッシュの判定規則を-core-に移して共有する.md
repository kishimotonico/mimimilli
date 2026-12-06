---
id: TASK-565
title: fixture が写している DLsite キャッシュの判定規則を core に移して共有する
status: Done
assignee: []
created_date: '2026-12-06 01:37'
updated_date: '2026-12-06 11:52'
labels:
  - server
  - refactor
dependencies: []
priority: low
ordinal: 717000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の V8。fixture/state.ts:150-185 の fixtureDlsiteResolutionHead（「realのDlsiteCache.resolveHeadと同じ順」）と fixtureUsableDlsite（「realのreadUsableDlsiteと同じ判断」）が、失敗記録の優先・TTL・miss の判定と版文字列の形式を独自に再実装している。fixture と real は相互 import 禁止なので、純粋な規則を core に置いて両方から呼ぶ。ARCHITECTURE の「fixture 固有の判定を作らない」をこの領域にも適用する。fixture 内の「realの…と同じ」コメントの残り（約17か所）も同じ観点で見る。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 DLsite キャッシュの解決順と利用可否の判定が core の関数1つずつにあり、real と fixture の両方がそれを呼ぶ
- [x] #2 fixture 内で real の規則を写したと書かれた箇所を見直し、残すものは理由が説明できる
- [x] #3 DLsite 関連のテストが fixture と real の両方で通る
<!-- AC:END -->
