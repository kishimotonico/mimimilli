---
id: TASK-544.6
title: 作品ごとに再生履歴を消せるようにする
status: Done
assignee: []
created_date: '2026-12-03 15:47'
updated_date: '2026-12-03 16:46'
labels:
  - ui
  - server
dependencies:
  - TASK-544.3
parent_task_id: TASK-544
priority: high
ordinal: 675000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品ごとに再生履歴（再開位置と最後に再生した日時）を消せるようにする。聴いたが未再生のままにしておきたい、といった用途。作品ページの … メニューの「再生履歴を消す」から使い、トーストの「元に戻す」で取り消せる。資料はメイン作業ツリーの tmp/redesign-work-page/（gitignore 下で worktree には無い）。モックの状態は mock.html のハッシュ名で示す。

サーバー（子3に依存しない。段階1で先に進めてよい）: 作品の再開位置と lastPlayedAt を消す API と、取り消しで消す前の値に戻す手段を足す。core・real（server/src/adapters/real/userWorkStateRepository.ts 付近）・fixture（server/src/adapters/fixture/playback.ts 付近）の両アダプタに入れ、両アダプタを通す契約テストで値の意味を縛る。shared の API 型も足す。

クライアント（子3 TASK-544.3 の作品ページの上に作る。モック: #more-menu・#cleared・#cleared-playing、スクリーンショット mock-shots-v3/more-menu.png・cleared.png・cleared-playing.png・resume.png）:
- … メニューの「再生履歴を消す」は、再開位置も最後に再生も無い作品では無効
- 消すと、再開位置・カバーの進捗帯・トラックの再開表示・情報欄の「最後に再生」が消え、再生ボタンは「続きから」でなくなる。トースト「再生履歴を消しました」に「元に戻す」
- 再生中の作品でも押せる。再生は止めず、記録だけを消す
- 一覧・右ペインなど同じ作品を表示している場所にも反映される
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品の再開位置と最後に再生した日時を消す API と、消す前の値に戻す手段が real・fixture の両アダプタにあり、両アダプタを通す契約テストが通る
- [x] #2 作品ページの … の「再生履歴を消す」は、再開位置も最後に再生も無い作品では無効になる（#more-menu）
- [x] #3 消すと再開位置・カバーの進捗帯・トラックの再開表示・情報欄の「最後に再生」が消え、一覧と右ペインにも反映される（#cleared）
- [x] #4 トースト「再生履歴を消しました」の「元に戻す」で消す前の状態に戻る
- [x] #5 pnpm test:smoke が通る
- [x] #6 プレイヤーに読み込まれている作品では「再生履歴を消す」が無効になる（再生中の保存が消去の後に届いて再開位置が復活するのを防ぐ）
<!-- AC:END -->

















## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
統括の決定（2026-12-04）: 再生中に消すと保存キューの resume が DELETE の後に届いて再開位置だけ復活するため、プレイヤーに読み込まれている作品では「再生履歴を消す」を無効にする（mock v3 の「再生中に消去」は採らない）。取り消し（PUT）が 400 等で失敗したら、エラーのトーストを出して作品詳細を取り直す。
<!-- SECTION:NOTES:END -->
