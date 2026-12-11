---
id: TASK-582.12
title: キューへ入れる入口を1本にし、作品の展開を server でまとめて行う
status: Done
assignee: []
created_date: '2026-12-11 01:17'
updated_date: '2026-12-11 02:28'
labels:
  - player
  - architecture
dependencies:
  - TASK-582.11
parent_task_id: TASK-582
priority: high
ordinal: 759000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計レビュー指摘2・3・4・9・11・16と、聴了の意味（8）。再生準備の道が2本（playWork の直 await＋guard と状態機械の prepareWork）、作品まるごとの展開が作品の数だけ詳細を取る、入れる位置とバージョンを指定できない、一覧の表示が詳細キャッシュ頼み。入口を「何を・どこから・どこへ」の1本にし、展開はまとめて返す server の口で行い、項目の控えに一覧を描く事実を持たせる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 server に作品 ID の列から、指定か既定のバージョンのトラック（ID・題・番号・長さ）と作品の題・カバーの版をまとめて返す API がある（契約テスト）。expandWholeWork はこれと同じ場所の規則で展開する
- [x] #2 再生・続きから・トラック行・次に再生・末尾に追加・ファイルが、1つの入口（入れるもの・始める位置・置き換え／直後／末尾／指定の項目の前・任意の variantId）を通り、準備は状態機械だけが行う。playWork の直 await と playRequestGuard の二重が無くなる
- [x] #3 キューを捨てる操作（置き換え・停止・reset）は、取得待ちの追加も捨てる（単体テスト）
- [x] #4 項目の控えに番号・長さ・カバーの版があり、キューの一覧は詳細キャッシュ無しで番号・長さ・残り時間を出す。詳細キャッシュはあれば題を差し替えるだけ
- [x] #5 聴了は、先頭から、または続きからで始めたまとまりの final を自然に聴き終えたときだけ付く。トラック行の途中から始めたまとまりでは付かない（recordWrites の単体テスト、ADR-0052 に反映）
- [x] #6 100作品を選んでキューへ足すとき、server への要求が作品の数に比例しない（単体テストか計測）
- [x] #7 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
