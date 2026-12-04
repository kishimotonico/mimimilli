---
id: DRAFT-88
title: 作品ページの編集フックと集中モードの React 設計を整理する
status: Draft
assignee: []
created_date: '2026-12-04 10:42'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-545 のあとの React 設計の点検で出た指摘。進めるかどうか、どこまで直すかは未定。
- useWorkPageEditor（約450行、公開メンバー十数個）が、正本の読み書きと直列化・タイトル/URL/タグの保存・元に戻す・タグ削除の確認ダイアログを1つで持つ。useDlsiteLink は Pick で約10個をつまんで使う。土台の「正本への保存」と項目ごとの編集に分ける案
- WorkTitleEditor と WorkUrlsField の確定処理（空・変更なしなら閉じる→保存中フラグ→保存→結果で閉じるかエラー）がほぼ同じ形で重複。共通のフックにまとめる案
- FocusMode の「開いているのに再生していなければ閉じる」を effect と ref のフラグで行っている。再生が止まる操作の側で閉じる案。開いた元へのフォーカス復帰も ref 2本・effect 2つ・setTimeout で重い
- useWorkPlayHistoryClear の useCallback は useMutation の戻り値を依存に入れていて効いていない。clearingRef と isClearing の二重管理、mountedRef
- FocusMode.test の is-idle クラス依存（data-idle を見る）
<!-- SECTION:DESCRIPTION:END -->
