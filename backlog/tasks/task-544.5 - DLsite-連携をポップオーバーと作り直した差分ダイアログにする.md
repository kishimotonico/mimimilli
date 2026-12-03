---
id: TASK-544.5
title: DLsite 連携をポップオーバーと作り直した差分ダイアログにする
status: Done
assignee: []
created_date: '2026-12-03 15:47'
updated_date: '2026-12-03 17:41'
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
- [x] #1 情報欄の DLsite 行を押すと #dlsite のポップオーバーが開き、状態ピル・コード入力・「コードを保存」「取得結果を確認」・「この作品は連携しない」が働く
- [x] #2 「取得結果を確認」で開く差分ダイアログが #dlsite-diff・#dlsite-diff-na のとおり、変更／追加するタグ／変更なし の節と件数、現在・反映後の2段、同一・対象外とその理由、置き換え、適用済みのタグの折りたたみを出す
- [x] #3 項目と初期選択が今の DlsiteEditor と同じで、「N 件を選択」が選択に追従し、「選択内容を適用」で選んだものだけが反映される
- [x] #4 適用に失敗するとダイアログを閉じずにエラー文言を出す
- [x] #5 適用後のトーストの「元に戻す」で適用前の値に戻る
- [x] #6 旧 DlsiteEditor の入れ子モーダルがコードから無くなり、差分の項目・初期選択・失敗時を unit で押さえ、pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-544.3 からの申し送り: WorkStatusWarnings の DLsite 系警告はテキストだけ残っている。「DLsite連携で保存すると確定します」「…連携しない設定にできます」などの文言を、情報欄の DLsite 行の操作に合わせて見直す。

統括の決定（レビュー後）: TASK-544.4 を先に統合ブランチへ入れ、544.5 はその上に載せ直して useWorkPageEditor と統合する（snapshot・blockedMessage・保存の直列化・projection 通知を1本化。DLsite 適用の取り消しは CAS つき PATCH 1回で原子的に戻すため usePatchWorkSourceMutation に tags? を戻し、ADR-0028 の用途に足す。元に戻すの文言と出し直し規則は共通の offerUndo に寄せる）。あわせてレビュー指摘を直す: 正本の読み込み失敗の理由表示、409 source_changed で source を取り直す、元に戻すの基準（current.sourceRevision !== preview.sourceRevision なら取り直して差分を作り直す）、差分ダイアログを閉じた後のフォーカスを DLsite 行へ（fallbackFocus と smoke）、dlsiteFetchError.ts の古いコメント、連携しない・取得の無効判定を snapshot にそろえる、状態ピルの冗長な三項、元に戻すの 409 は専用文言、stale のときダイアログに「取得し直す」。
<!-- SECTION:NOTES:END -->
