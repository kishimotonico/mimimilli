---
id: TASK-539
title: トーストを Ark の Toast に載せ替え、エラーと取り消しを並べて出せるようにする
status: In Progress
assignee: []
created_date: '2026-11-27 19:57'
updated_date: '2026-12-03 02:42'
labels:
  - ui
dependencies: []
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
現行のトーストは自作の単一ホストで、1件だけを優先順位（error > action > notice）で選び、選ばれなかった要求を即時破棄する。error は手動クローズのみなので、エラーが出ている間に自作スマートフォルダーを削除する（useSmartFolderEditor）・検索の保存を上書きする（useSaveSearch）と、取り消しのトーストが破棄され、取り消す手段が無くなる。useToast.ts の「負けた情報は別の場所から辿れる」前提がこの2か所で崩れている。

方針（2026-12-03 ユーザー合意）: Ark の Toast に載せ替え、優先順位による選択と破棄をやめる。同時表示は最大3件。発行元ごとに固定の id で create し、同じ発行元の再発行はその場で置き換える。error は手動クローズのみのまま、ほかの通知を塞がない。action（元に戻す等）を押したら閉じる（Ark の標準）。発行元のアンマウントで取り下げる（現行の dismissOnUnmount 相当）は自前で持つ。ADR-0043 の「トーストは Ark に載せない」逸脱を解消する。

最初に小さく試作して確かめること（崩れたら止めて統括へ相談）: Ark Dialog の上でトーストを押せるか（dismissable の branch 登録でダイアログの外側判定から外れるか）、再生バーの上に出す位置（aboveDock）を保てるか、ダイアログの中から Alt+T でトーストへフォーカスを移せるか（移せればダイアログ内の取り消しへキーボードで届く。必須ではない）。

調査メモ: 統括の scratchpad の research.md（現行規則・全呼び出し元の表・却下済みのキュー型の理由・Ark Toast の能力）を実装担当に渡す。経緯: doc-13 §6、TASK-531.6、ADR-0043。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 試作で、ダイアログの上でトーストを押せること・再生バーの上の位置を保てること・ダイアログ内から Alt+T で届くかを確かめ、結果を ADR-0043 に書いている
- [x] #2 トーストが Ark の Toast になり、自作の単一ホストの優先順位による選択と即時破棄の仕組みが rg で残らない
- [x] #3 エラーのトーストを出したまま自作スマートフォルダーを削除・検索の保存を上書きしても、取り消しのトーストが並んで出て、押すと元に戻る（unit と smoke で縛る）
- [x] #4 同時表示は最大3件で、同じ発行元からの再発行は新しく積まずにその場で置き換わる
- [x] #5 error は手動クローズのみ、ほかは寿命で消え、hover と focus の間は止まる。発行元のアンマウントで取り下げる要求は従来どおり消える
- [x] #6 ダイアログの上でトーストを押せ、押してもダイアログは閉じない。ダイアログ内の取り消しが従来どおり働く
- [x] #7 docs/design-system.md のトーストの節と ADR-0043 が実装と一致し、pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->















## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
調査メモは doc-14。
<!-- SECTION:NOTES:END -->
