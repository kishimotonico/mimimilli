---
id: TASK-545.2
title: 集中モードに入った直後の Space と ←→ を効かせ、再生エラーを出し、再生オプションのトリガーで Space を再生に回す
status: Done
assignee: []
created_date: '2026-12-04 06:31'
updated_date: '2026-12-04 07:06'
labels: []
dependencies: []
parent_task_id: TASK-545
priority: medium
ordinal: 678000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
対象は FocusMode.tsx・PlaybackOptionsMenu.tsx・focus-mode.css と対応する unit・smoke。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 集中モードを開いた直後に Space で再生と一時停止が切り替わり、←→ で10秒シークする。集中モードは閉じない
- [x] #2 集中モードを閉じたときのフォーカスの戻り先、Esc、ダイアログが前面にあるときの扱いは今のまま
- [x] #3 集中モードの中で再生エラーの内容と再試行・閉じるが見える。操作のない間も隠れない
- [x] #4 再生オプションのトリガーにフォーカスがあるとき Space は再生と一時停止を切り替える。Enter とクリックではメニューが開く
- [x] #5 unit と smoke を足す: 開いた直後の Space、集中モードのエラー表示、再生オプションのトリガーの Space
<!-- AC:END -->
