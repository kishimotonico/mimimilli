---
id: TASK-544.3
title: 作品ページを作り直し、右ペインを見るだけにする
status: Done
assignee: []
created_date: '2026-12-03 15:47'
updated_date: '2026-12-03 16:45'
labels:
  - ui
dependencies: []
parent_task_id: TASK-544
priority: high
ordinal: 672000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品詳細（WorkDetail）を、作品ページ `/work/:id` と見るだけの右ペインに作り直す。作品ページは今の全画面詳細のヒーローを保ったまま、トラックと情報欄を同時に見せる。編集の入口（作品編集ダイアログ・情報ダイアログ・鉛筆2つ）はここで外し、その場の編集は子4・子5で戻す。それまで統合ブランチ上では編集できない中間状態になってよい。資料はメイン作業ツリーの tmp/redesign-work-page/（gitignore 下で worktree には無い）。モックの状態は mock.html のハッシュ名で示す。

対象: client/src/features/library/ui/{WorkDetailPage,PreviewPane,PreviewPaneSlide}.tsx、preview/{WorkDetail,WorkMetadataActions,WorkTagEditor,WorkEditDialog,WorkInfoDialog,WorkStatusWarnings,WorkTrackList,WorkPlayButton}.tsx。棚卸しは inventory-code.md の §1・§3。

作品ページ（モック: #single・#resume・#idle・#long・#long-open・#scrolled、幅固定は -wide / -narrow。スクリーンショット mock-shots-v3/single.png・resume.png・folder-tooltip.png・more-menu.png、mock-shots-v2/03-long-wide.png・04-scrolled-wide.png・11-single-narrow.png・13-long-narrow.png）:
- ヒーローは今の値のまま（カバー220・タイトル30px・列880）。再生スプリットボタンとカバー拡大も今のまま
- アクション列: ♡、フォルダー（ツールチップ「ファイルで開く」と物理パス。押すとファイルモードの作品フォルダーへ）、…（「再生履歴を消す」はこのタスクでは無効のまま置く、区切り、「登録解除」）
- 内容幅1000px以上で列1160の「トラック｜情報（280px、上に貼り付く）」、未満で列880の縦積み。トラックの見出し「トラック」は1段だけ貼り付く帯。見出しの右に要素を置かない（将来トラックリストの切り替えが入る席）
- 長いタイトルは33字以上25px、57字以上22px。タグは先頭8個＋「+N」（押すと全部）
- 情報欄: 関連URL（ラベルだけのリンク）・DLsite（状態1行）・追加日・最後に再生。このタスクでは表示だけ
- 欠損・エラーの警告（WorkStatusWarnings）の「Filesで開く」「登録解除」は残す。「連携設定を編集」は開き先の編集ダイアログが無くなるので外す（DLsite の操作は情報欄の DLsite 行に集まる。子5）

右ペイン（モック: #lib・#lib-long、mock-shots-v2/05-lib-long.png）: 見るだけ。タイトルは作品ページへのリンク、↗「作品ページ」ボタン、閉じるは ×。タグの ＋・× は出さない。長いタイトルは19px、57字以上は17px で4行まで（それ以上は省略）。

外すもの: 作品編集ダイアログ、作品の情報ダイアログ、タグ列とアクション列の鉛筆、「全画面へ展開」。一括 draft 保存の仕組み自体の撤去は子4、DlsiteEditor の作り直しは子5。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品ページのヒーローとアクション列が #single のとおり（♡・フォルダー［ツールチップに「ファイルで開く」と物理パス、押すとファイルモードの作品フォルダーへ］・…［無効の「再生履歴を消す」、「登録解除」］）
- [x] #2 内容幅1000px以上で列1160の「トラック｜情報（280px、上に貼り付く）」、未満で列880の縦積みになる（#single-wide・#single-narrow と比べて一致）
- [x] #3 スクロールでトラック見出しの帯だけが1段貼り付き（#scrolled）、長いタイトルは33字以上25px・57字以上22px（#long）、タグは先頭8個＋「+N」で押すと全部出る（#long-open）
- [x] #4 情報欄に関連URL（ラベルのリンク）・DLsite（状態1行）・追加日・最後に再生が値だけで出る
- [x] #5 作品編集ダイアログ・作品の情報ダイアログ・鉛筆2つ・「全画面へ展開」・警告の「連携設定を編集」がコードから無くなっている
- [x] #6 右ペインが #lib・#lib-long のとおり、タイトルのリンク・↗「作品ページ」・閉じる × を持ち、タグの ＋・× が無く、長いタイトルが19px／17px（4行で省略）になる
- [x] #7 関連する unit と smoke が新しい構成に合わせて直っていて、pnpm test:smoke が通る
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
AC#1 の「再生履歴を消す（無効）」は TASK-544.6 の UI で足す（統括の指示で 544.3 では置かなかった）。
<!-- SECTION:NOTES:END -->
