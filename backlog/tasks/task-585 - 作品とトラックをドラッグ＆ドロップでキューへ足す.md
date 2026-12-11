---
id: TASK-585
title: 作品とトラックをドラッグ＆ドロップでキューへ足す
status: Done
assignee: []
created_date: '2026-12-11 06:00'
updated_date: '2026-12-11 08:39'
labels:
  - player
  - dnd
dependencies: []
priority: medium
ordinal: 765000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
DRAFT-99 の仕様を決めたもの。ドラッグ元は作品（既存の作品のドラッグ。複数選択中は選択全体を一覧の表示順で）と、作品ページのトラック行（新設。1行ずつ）。ファイルモードの行は対象外。落とし先は (1) 再生バーのキューボタン＝末尾に追加 (2) 開いているキューのパネルの一覧＝落とした位置に挿入。ボタンの上で約600ms 留まるとパネルが開き、そのまま一覧へ落とせる。ドロップは再生を始めない。バーが出ていない（何もキューに無い）ときは落とし先が無い。入口は usePlayWork 経由で QueueRequest の insert（end / before）。見た目はサイドバーのドロップ先と同じ流儀（ドラッグ中は --acc の枠と --acc-soft の地、上にいる間は濃い地）、パネルの線は並べ替えと同じ .is-drop-before / .is-drop-after。落とした後の知らせ・飛ばした件数のトーストは、メニューの「キューに追加」と同じ。モバイル幅ではドラッグを登録しない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品（1件・複数選択）をバーのキューボタンへ落とすと、キューの末尾に一覧の表示順で入り、再生中の項目は変わらない（smoke）
- [x] #2 作品とトラック行を、開いたキューのパネルの行の間へ落とすと、その位置に入る。最後の行の下・一覧の余白なら末尾。見出しの上なら、その見出しのまとまりの前（smoke）
- [x] #3 ドラッグ中にキューボタンの上で約600ms 留まるとパネルが開き、そのまま一覧へ落とせる
- [x] #4 作品ページのトラック行をドラッグでき、サイドバーのコレクションは落とし先にならない（ドラッグ中に dim になる）
- [x] #5 ドラッグ中、落とせるキューボタン・パネルはサイドバーと同じ流儀で示され、パネル内の並べ替えの線と同じ線で挿入位置が出る。キュー内の並べ替えは今のまま動く
- [x] #6 docs/design-system.md の再生キューの節と ADR-0052 の操作表を今の形に書き換える
- [x] #7 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
ドラッグデータ: 作品 {type:work, ids(表示順)}、トラック {type:track, workId, trackId}。落とし先はバーのキューボタン(末尾)とパネル一覧(行の間・余白)。smoke 4本追加、全体 smoke 156、unit 2372 通過。
<!-- SECTION:NOTES:END -->
