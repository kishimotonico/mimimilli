---
id: TASK-567
title: client の effect による同期と広すぎる購読を、描画中の導出と狭い購読に置き換える
status: Done
assignee: []
created_date: '2026-12-06 01:38'
updated_date: '2026-12-06 14:23'
labels:
  - client
  - refactor
dependencies: []
priority: low
ordinal: 719000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の F3（CoverImg 分）・S1〜S6。CoverImg のエラー状態を effect で後追いリセットし、id や版が変わった最初の描画で前のプレースホルダーを出す（entities/work/ui/CoverImg.tsx:32-38）。UnregisteredTab が DLsite ジョブ状態を丸ごと購読し、candidateDlsiteDisplay が毎回新オブジェクトを返すため memo(UnregisteredRow) が効かない（UnregisteredTab.tsx:99）。ScanModal の useActiveTab がタブの着地を effect 3本と補助 state でつなぐ（ScanModal.tsx:163-196）。選択の移動ごとに history.replaceState が同期で走り、キーのオートリピートで Chrome の回数制限に当たりうる（useRouteHistorySync.ts:137-153、要検証）。TooltipHost の context が開閉ごとに変わり、マウント中の全 WithTooltip が描き直される可能性（TooltipHost.tsx:46、要計測）。TagPrefixSettings が entities/tag の useTagPrefixes と同じ query を書き直し、変更系と無効化を feature に持つ（ADR-0028 の方針外）。ScanRuntime のトースト発行元が3つで2枠が未使用。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CoverImg で別の作品・版へ替わったとき、前のエラー状態が1フレームも出ない
- [x] #2 DLsite 取得の進捗イベントで、状態の変わっていない未登録候補の行が描き直されない
- [x] #3 ScanModal のタブの着地が effect なしで描画中に決まり、既存の着地のテストが通る
- [x] #4 矢印キーを押し続けても URL・履歴エントリーと route がずれない（replace をまとめるか、回数制限に当たらないことを実測で示す）
- [x] #5 タグ prefix の取得は useTagPrefixes を使い、変更系と必須の無効化が entities/tag にある
- [x] #6 ScanRuntime のトースト発行元が使う枠だけになる
- [x] #7 最小タイルの作品グリッドでポインターを横切らせたときの HostedTooltip のコミット時間を測って実装メモに記録し、1コミット 8ms を超えるなら別タスクを起票した
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-559 から: TagCombobox の excluded の Set（doc-17 L8 の suggestions の Set）は未対応。ここで扱う

実測（作業 worktree task-567、agent-browser の実 Chrome 147、fixture large）。
#4 履歴の replace: 作品グリッド・リストで矢印キーを約27〜30回/秒で押し続ける再現（KeyboardEvent を33msごとに発火）。修正前は10秒で replaceState が約230回、20秒で約460回、約25回/秒で30秒続けると URL(?work=) と選択がずれたまま戻らなかった（RJ501003 と RJ501007 など）。約80回/秒では10秒でずれが11秒後も残った。Chrome の回数制限（約200回/10秒）に当たる。修正後（前回の書き込みから100ms 空けば即時、詰まれば末尾1件を trailing）は30秒で keys 439 に対して書き込み 288（約10回/秒）、終了時に URL と選択が一致。
#5（AC#7）ツールチップ: Profiler を TooltipHost の外側に置き（一時の計装・コミットなし）、1回の開閉で起きるコミットの actualDuration を測定。最小タイル(72px)のグリッド・エラー行(HostedTooltip 57件マウント)で、開く・閉じるそれぞれ大きいコミットが2つ。dev ビルド・StrictMode なしで 6.6〜10.0ms（開く 7.5〜10.0、閉じる 6.9〜9.4）、StrictMode ありで 11.9〜17.4ms。マウント数の少ない画面（HostedTooltip 20件）ではほぼ0ms。1コミット 8ms 超のため TASK-571 を起票。
レビュー対応で決めたこと: 終端で ScanRuntime の jobToast も消す（started を経ない合流で前の失敗トーストが残るため。設計時の「不要」から変更）。タグ prefix のトーストは mutateAsync の後で出し dismissOnUnmount: false（設定を閉じても出す）。
<!-- SECTION:NOTES:END -->
