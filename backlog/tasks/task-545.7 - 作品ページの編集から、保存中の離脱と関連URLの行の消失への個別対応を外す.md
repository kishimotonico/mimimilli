---
id: TASK-545.7
title: 作品ページの編集から、保存中の離脱と関連URLの行の消失への個別対応を外す
status: Done
assignee: []
created_date: '2026-12-04 10:11'
updated_date: '2026-12-04 10:16'
labels: []
dependencies: []
parent_task_id: TASK-545
priority: medium
ordinal: 683000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-545.1 で入れたレアケース対応が、頻度に見合わない複雑さを編集部品全体に広げている。ローカル保存の数十msの間に離脱して失敗する場合と、編集中の URL 行が他で消えた場合は、汎用の経路（競合メッセージと読み直し）に任せる。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 WorkPageEditor の公開面から isMounted・showError・reportIfLeft が無くなり、WorkTitleEditor・WorkUrlsField・useDlsiteLink に表示中かどうかの分岐が無い
- [x] #2 保存の失敗が離脱後にも見えることが必要なら、エディタ内の1か所（トーストの出し方）で決めている。部品ごとの分岐は持たない
- [x] #3 saveUrl の lost 経路（staleBase の読み直し・lost フラグ・行を閉じる分岐・フォーカス先のフォールバック）が無く、競合は従来どおりメッセージと読み直しで扱う
- [x] #4 削った経路のためだけの unit・smoke を削除し、残すテストの期待値は緩めていない
- [x] #5 変更範囲の unit が通り、最後に pnpm check と pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
エラーのトーストは自動では消えないので、離脱後に残す仕組みは入れず toast.error のまま（AC#2 は「必要なら」に当たらない）。これにより TASK-545.1 の AC#1（離脱後のエラー・元に戻すの抑止）と AC#3（他で変わった URL 行を閉じる）は取り消し、競合は従来のメッセージと読み直しで扱う。削除したテスト: 保存中の離脱3件・URL行の消失2件。pnpm check 通過、pnpm test は server 1400・client 1885 通過。
<!-- SECTION:NOTES:END -->
