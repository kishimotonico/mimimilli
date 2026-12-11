---
id: DRAFT-101
title: グリッドのタイルのカバー下端に、聴きかけの進捗線を出す
status: Draft
assignee: []
created_date: '2026-12-11 10:39'
labels:
  - client
  - server
  - ui
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
YouTube のように、途中まで聴いた作品のカバー下端に3pxの柿色（--acc）の線を出したい。線の長さは「再開位置（通算）÷ そのバージョンの再生時間」で、Enter・ダブルクリックで続きから鳴る位置の予告になる。色は柿色に決定済み（赤はエラー表示と紛れる）。
要件が決まらない理由:
- resume は作品内のバージョン（playlistId）＋トラック内の秒を持つが、一覧の totalDurationSec は既定のバージョンの合計。そのまま割ると既定以外で聴きかけたときに線がずれる。通算位置と分母をサーバーで出す必要があり、catalog の tracks に長さの列が無い（DRAFT-94「トラック単位のデータと、プレイリスト項目が指す先の寿命を決める」）
- TASK-586（作品をまたぐプレイリスト）と doc-18・doc-19 の方向で、単独トラックの再生では続きからを書かない、作品内構成の改名などが進行中。これの着地を待つ
- 続きからの保存は5秒ごとだが一覧の取り直しは節目だけ（ADR-0028）なので、線は取り直すまで古い。受け入れるか
- totalDurationSec が null の作品の割合を実データで数えてから決める
検討はアーティファクト「グリッドタイルの情報設計」 https://claude.ai/artifact/NsXynGk3ppGMeBc1PhXvCv と TASK-587（カバーの小箱）。
<!-- SECTION:DESCRIPTION:END -->
