---
id: TASK-544.5
title: DLsite 連携をポップオーバーと作り直した差分ダイアログにする
status: To Do
assignee: []
created_date: '2026-12-03 15:47'
labels:
  - ui
dependencies:
  - TASK-544.3
parent_task_id: TASK-544
priority: high
ordinal: 674000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品編集ダイアログの中の入れ子モーダルだった DLsite 連携を、作品ページ情報欄の DLsite 行から開くポップオーバーと、見やすく作り直した差分ダイアログ「DLsite情報の適用」にする。子3（TASK-544.3）の作品ページの上に作る。資料はメイン作業ツリーの tmp/redesign-work-page/（gitignore 下で worktree には無い）。モックの状態は mock.html のハッシュ名で示す。

対象: client/src/features/library/ui/preview/DlsiteEditor.tsx、features/library/model/workEditReconcile.ts の DLsite 部分（defaultDlsiteApplySelection など）。

仕様（モック: #dlsite・#dlsite-diff・#dlsite-diff-na、スクリーンショット mock-shots-v3/dlsite.png・dlsite-diff.png・dlsite-diff-na.png）:
- ポップオーバー: 見出し「DLsite連携」と状態ピル（連携済み／未連携）、RJ/VJ コードの入力（プレースホルダー「RJ123456 / VJ123456」）、「コードを保存」「取得結果を確認」、チェック「この作品は連携しない」。入力欄で Enter は「取得結果を確認」、Esc で閉じる
- 差分ダイアログ: 見出し「DLsite情報の適用」とコード。節は「変更」「追加するタグ」「変更なし」で、それぞれ件数を出す。変更の行は「現在」「反映後」の2段で、カバーは画像で見せる。変更なしの行は「同一」か「対象外」と、対象外の理由（例「DLsiteにURLがありません」「画像を取得できていません」）。追加するタグで既存タグを置き換えるものは「置き換え」と元のタグを並べる。適用済みのタグは「適用済みのタグ（N）」の折りたたみ。フッターに「N 件を選択」「キャンセル」「選択内容を適用」（0件なら弱く）。適用に失敗したらフッターの上にエラー文言を出し、ダイアログは閉じない
- 項目（タイトル・URL・カバー・追加するタグ）と初期選択は今の DlsiteEditor と同じ（defaultDlsiteApplySelection）
- 適用後にトースト「DLsite情報を適用しました」を「元に戻す」付きで出し、押すと適用前の値に戻る
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 情報欄の DLsite 行を押すと #dlsite のポップオーバーが開き、状態ピル・コード入力・「コードを保存」「取得結果を確認」・「この作品は連携しない」が働く
- [ ] #2 「取得結果を確認」で開く差分ダイアログが #dlsite-diff・#dlsite-diff-na のとおり、変更／追加するタグ／変更なし の節と件数、現在・反映後の2段、同一・対象外とその理由、置き換え、適用済みのタグの折りたたみを出す
- [ ] #3 項目と初期選択が今の DlsiteEditor と同じで、「N 件を選択」が選択に追従し、「選択内容を適用」で選んだものだけが反映される
- [ ] #4 適用に失敗するとダイアログを閉じずにエラー文言を出す
- [ ] #5 適用後のトーストの「元に戻す」で適用前の値に戻る
- [ ] #6 旧 DlsiteEditor の入れ子モーダルがコードから無くなり、差分の項目・初期選択・失敗時を unit で押さえ、pnpm test:smoke が通る
<!-- AC:END -->
