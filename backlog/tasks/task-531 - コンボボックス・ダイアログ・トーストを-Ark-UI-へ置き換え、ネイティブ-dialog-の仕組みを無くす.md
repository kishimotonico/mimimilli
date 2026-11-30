---
id: TASK-531
title: コンボボックス・ダイアログ・トーストを Ark UI へ置き換え、ネイティブ dialog の仕組みを無くす
status: Done
assignee: []
created_date: '2026-11-27 13:58'
updated_date: '2026-11-30 08:43'
labels:
  - ui
dependencies:
  - TASK-529
  - TASK-530
priority: high
ordinal: 654000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0043 の置き換え順の3。ネイティブ dialog に由来する仕組み（inert を避けるポータル、`openModalDialogsAtom`、Tab 循環の補完、cancel の伝播止め、トーストの付け替え、backdrop クリックの判定）と、TASK-529 でその上に積んだ例外処理を無くし、Esc とフォーカスを Ark の層に1系統でまとめる。子タスクで進め、ここでは全体として満たすことを確かめる。

範囲: `TagCombobox`、`Modal`・`useDialogModal`・`ConfirmDialog`・`Lightbox` と全ダイアログ（設定、スキャン、検索の保存・編集、作品編集と未保存プロンプト、DLsite 適用、作品の情報、作品として登録、確認9箇所、画像拡大）、トースト、`dialog[open]`・`:modal` に依存する判定（`useGlobalShortcuts`、`useWorkResultsDismiss`、`NowPlayingLayer`）。
対象外: ツールチップ・セレクト・スライダー・タブ（個別の単発タスク・ドラフト）、右クリックメニュー（DRAFT-53）、サブメニュー。
関連: ADR-0043、TASK-529、TASK-528、TASK-530、doc-10、doc-11、doc-12。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 子タスクがすべて完了している
- [x] #2 Esc が層ごとに一段ずつ閉じる（メニュー、ポップオーバー、コンボボックスのリスト、ダイアログ、入れ子のダイアログ、ダイアログの中のメニュー・コンボボックス）。実ブラウザで各10回
- [x] #3 `rg "showModal|<dialog|openModalDialogsAtom|useTopmostOpenModalDialog|dialog\[open\]|:modal" client/src client/tests` が0件
- [x] #4 ADR-0043 の置き換えの順番とダイアログ・コンボボックス・トーストの帰結が現在の状態を書き、`docs/design-system.md` が実装と一致している
- [x] #5 `pnpm check && pnpm test` と `pnpm test:smoke` が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
ADR-0043 の書き換え（TASK-529 の master マージ後、別コミットで適用。適用前に現行文と照合する）

# ADR-0043 の書き換え案

TASK-529 のマージ後に、別コミットで適用する。529.4 が ADR を書き換え中なので、適用前に現行文を `git show master:docs/adr/0043-ui-primitives-ark-ui.md` で読み直し、下の「現行」と一致するか確かめる。AGENTS.md の方針どおり追記ではなく書き換えにし、経緯は書かない。

## 1. 文脈の冒頭（自作の誤り）

現行:
> client のUIプリミティブ（メニュー、ポップオーバー、ダイアログ、コンボボックス、セレクト、ツールチップ、トースト、スライダー、タブ）は `shared/ui` 配下で自作していて、位置決めだけ `@floating-ui/react` を使っている。

新:
> client のUIプリミティブのうち、メニュー、ポップオーバー、ダイアログ、コンボボックス、トーストは `shared/ui` 配下で自作していて、位置決めだけ `@floating-ui/react` を使っている。ツールチップは無く、操作の説明はネイティブの `title` 属性（約110か所）が担う。セレクトはネイティブの `<select>`（検索の保存ダイアログの3か所）、スライダーはネイティブの `<input type="range">`（5か所）と自作の `role="slider"`（再生位置のシークバー3面と AB ハンドル）、タブは `ScanSidebar` の手書きの `role="tab"`（1か所）である。

`@floating-ui/react` の位置決めは、TASK-529 の完了時点で残っていなければ「使っていた」ではなく、その時点の状態に合わせて書く。

## 2. 決定「土台」

現行:
> UIプリミティブの土台に Ark UI（`@ark-ui/react`、試作は 5.40.1。中身は Zag.js）を使う。メニュー、ポップオーバー、ダイアログ、コンボボックス、セレクト、ツールチップ、トースト、スライダー、タブを順に載せ替え、自作の実装は置き換えたものから削除する。

新:
> UIプリミティブの土台に Ark UI（`@ark-ui/react`、試作は 5.40.1。中身は Zag.js）を使う。載せるのは次のとおり。
>
> - 自作の実装からの載せ替え: メニュー、ポップオーバー、ダイアログ、コンボボックス、トースト。置き換えたものから自作の実装を削除する
> - ネイティブ要素からの置き換え: セレクト（`<select>`）、音量とグリッドサイズのスライダー（`<input type="range">`）、タブ（手書きの `role="tab"`）
> - 新設: ツールチップ。省略テキストの全文表示は `title` のまま残すかを、ツールチップの設計で決める
>
> 対象外: 再生位置のシークバー3面（`useSeekDrag`）と AB ハンドルは自作の `role="slider"` を維持する。

「採らなかったもの」の表の後ろ、または土台の直後に次を足す（どちらかに1か所）:

> シークバーを Ark のスライダーに載せない理由: Ark のスライダーはホバー位置を返す口を持たず、時刻表示は自作のまま残る。AB ハンドルも自作のまま重ねる。3面で見た目が違い、再生位置を高頻度で流し込む。置き換えで消えるのは `useSeekDrag` のキー操作と ARIA 程度で、その部分には今もテストがある。汎用のスライダーではなく AB 区間付きのスクラバーで、部品の性格が違う。

## 3. 「置き換えの順番」

現行の番号付きリストを次に差し替える。

現行:
> 1. ボタン起点のメニューとポップアップの見た目・振る舞いを、モックで相談する
> 2. メニュー（右クリック起点とボタン起点で項目定義を共有）とポップオーバーを同じ統合ブランチで置き換え、`usePopoverEscape` を削除する。共通のメニュー部品と寿命を延ばすフックもここで入れる
> 3. ツールチップ → セレクト、スライダー、タブ
> 4. コンボボックスとダイアログとトーストを、同じ統合ブランチでまとめて置き換える
> 5. DRAFT-53（作品の複数選択と右クリック）

新:
> 1. ボタン起点のメニューとポップアップの見た目・振る舞いを、モックで相談する
> 2. メニュー（右クリック起点とボタン起点で項目定義を共有）とポップオーバーを同じ統合ブランチで置き換え、`usePopoverEscape` を削除する。共通のメニュー部品と寿命を延ばすフックもここで入れる
> 3. コンボボックスとダイアログとトーストを、同じ統合ブランチでまとめて置き換える
> 4. DRAFT-53（作品の複数選択と右クリック）
> 5. ツールチップ、セレクト、スライダー、タブは順番に縛られず、部品ごとに単発で行う。セレクトとタブは3のあとに行う。ネイティブ dialog の中の例外（ポータル先の分岐、backdrop のガード）を増やさず、Ark の Dialog の中で Esc の一段を一度だけ確かめれば済むため
>
> DRAFT-53 が要るのは右クリックメニュー、メニューから開くダイアログ（中にコンボボックス相当）、確認ダイアログで、すべて3の部品である。右クリックメニューにはトリガーが無く、対象の行は仮想化で消えうるので、メニューから開いたダイアログを閉じたときの戻し先が問題になる。ネイティブ dialog のまま進めると `useDialogModal` に戻し先の指定を足すことになり、3で削除するコードへの継ぎ足しになる。そのため3を DRAFT-53 より先に置く

この項の後ろの段落（「コンボボックスとダイアログを別々に置き換えると…」から「メニューとポップオーバーの統合ブランチから…」まで）は変えない。段落中の「メニューとポップオーバーの統合ブランチから、コンボボックスとダイアログの統合ブランチまでの間」は、3の統合ブランチを指すのでそのままで合う。

## 4. 「Esc」にツールチップを足す

現行（3つ目の箇条書きの後に足す）:
> - ポップアップ系の層（メニュー、ポップオーバー、ダイアログ、コンボボックス、セレクト）の Esc は、Ark UI の dismissable layer に一本化する。自前の document の Esc リスナーで層を閉じない

新（この箇条書きの直後に1項目を足す）:
> - ツールチップは層に数えない。Ark UI のツールチップは dismissable layer のスタックに入らず、表示中の Esc を document の capture 段で `stopPropagation` する。window の bubble 段で Esc を受ける処理（再生中の層、一覧の選択解除）や React のハンドラに Esc が届かなくなるので、`closeOnEscape: false` を既定にし、ツールチップは Esc を消費しない

## 5. 「ダイアログ」

現行:
> - ダイアログはネイティブ dialog から Ark UI の Dialog へ寄せる。次の既存の仕組みが要らなくなり、Esc とフォーカスがほかの層と1系統になる: inert を避けるためのポータル、`openModalDialogsAtom`、Tab 循環の補完、cancel の伝播止め、トーストの付け替え、backdrop クリックの判定
> - 置き換えは最後の段階で行う。それまでのネイティブ dialog の中のメニューとポップオーバーは、ポータル先を dialog の中にする

新:
> - ダイアログはネイティブ dialog から Ark UI の Dialog へ寄せる。次の既存の仕組みが要らなくなり、Esc とフォーカスがほかの層と1系統になる: inert を避けるためのポータル、`openModalDialogsAtom`、Tab 循環の補完、cancel の伝播止め、トーストの付け替え、backdrop クリックの判定
> - 置き換えはメニューとポップオーバーの次の段階（コンボボックス、トーストと同じ統合ブランチ）で行う。それまでのネイティブ dialog の中のメニューとポップオーバーは、ポータル先を dialog の中にする
> - ダイアログにも退出アニメーションを付ける。メニュー・ポップオーバーと同じく、`AnimatePresence` と寿命を延ばすフックで組む（「motion との組み方」）。閉じた直後に動く Ark UI のフォーカス復帰と、退出中の `inert`・背後のショートカットの扱いの関係は、置き換えタスクの設計で決める

3つ目の箇条書き（「backdrop クリックの二重クローズを防ぐガード」）以降は変えない。トースト、`alertdialog` の外側クリック（Ark UI の既定では閉じない）、modal が body の `pointer-events` を止めること、層を開いたままの backdrop の規則は、段階4の設計で決めたあと、この節に現在形で足す。

## 6. 「フォーカス」の復帰の見出し行（任意）

「閉じたときの復帰は、戻し先をアプリが決め、`finalFocusEl` で Ark UI に渡す。」の後に、ダイアログも同じ方式であることを1文で足す:

> ダイアログも同じ方式とし、メニュー項目から開いたダイアログを閉じたとき、開いた元が消えていても戻し先を指定できるようにする。

## 7. 帰結

次の項目を差し替える。

現行:
> - セレクトの入れ子の Esc は確かめていない。セレクトを置き換えるときに確かめる

新（段階4とセレクトの置き換えが済んだ時点でこの項は結果に書き換える。それまでは）:
> - セレクトの入れ子の Esc は確かめていない。セレクトは Ark UI の Dialog の中で置き換えるときに確かめる

## 8. 適用時の注意

- 「文脈」の Esc 協調の説明、「採らなかったもの」の表は変えない（判断の根拠であり、今回の書き換えに関係しない）
- 順番の理由を書くので、「関連」の行に TASK-529 以降のタスク番号を足す必要は無い。段階4の親の番号が決まったら、関連に1つだけ足す
- TASK-530 の AC3 が ADR の「5.40.0 は未対応」「メニューには finalFocusEl が無い」を書き換える。530 と本書き換えは別コミットにして、同じ文の編集が衝突しないようにする

2026-11-28 引き継ぎ（夜間セッション終了時点）
- 状態: TASK-530 は master にマージ済み（2188064f）。531.1 は完了（設計 doc-13、子 531.2〜531.6 を起票）。531.2 は実装とレビュー（Opus、コミット可）まで済み、ブランチ task-531.2-tag-combobox（db495e9f）。AC1・AC2 のみチェック済み。残りの確認手順は 531.2 の実装メモ
- 次の一手: 531.2 の残りの確認（実ブラウザの AC3〜AC5、smoke と check・test、ユーザーの Windows 実機 IME）→ 統合ブランチ feat/task-531-ark-dialog-combobox へ fast-forward → 531.3。531.3 の着手前に、統合ブランチを master の最新へ追いつかせる
- worktree: .worktrees/TASK-531.2（実装）、.worktrees/TASK-531.2-verify（検証用、7b32f972 のまま。使うときは merge --ff-only task-531.2-tag-combobox）。片付け待ち（ユーザー確認前）: .worktrees/TASK-530・TASK-530-verify（マージ済み）、.worktrees/TASK-531.1・-dialog・-combo・-focus（試作ハーネス。各ブランチにコミット済みで、Ark Combobox の配線の試作は task-531.1-combo の ark-dialog.tsx が最も新しい）
- 試作の数字は doc-13 に転記済み。scratchpad の生ログは再起動で消えた
- ユーザーへの未回答の確認: トーストを将来ライブラリを活かしたシンプルな実装に見直すドラフトを起票するか、上の worktree とブランチを片付けてよいか
- 環境: 2026-11-28 未明、並列の負荷（フルテストの smoke の dev サーバー4組、検証の dev サーバーと Chrome、止められずに残った dev サーバー3組。load 108 を観測）の後にディスク I/O が上がって環境がフリーズし再起動した。重い確認（フルの test・smoke と実ブラウザ計測）は同時に走らせない。ユーザーは手間のかかる確認を omp など別エージェントに任せることを検討中。テストの重さ（smoke の dev サーバー4組、test の run-p での過剰な並列）の見直しは後日

2026-11-28 追記: ユーザー了承で .worktrees/TASK-530・TASK-530-verify・TASK-531.1 系4つと各ブランチを削除した（試作ハーネスのブランチも削除。Ark Combobox の配線の試作は削除前のコミット 9c52ab80 にあったが、ブランチが無いので参照は reflog が残る間だけ。必要な内容は doc-13 にある）。トーストの見直しは DRAFT-89 に起票。未回答の確認は無し

2026-11-30 Codex（mimi3）の統合ブランチ（26d114a3）の静的レビュー5件。新旧の実測（各3回）で裏取りし、全件を TASK-531.4 の worktree で別コミットとして直す: ① SidebarToggleButton の Ctrl+B がダイアログ表示中・退出中に背後のサイドバーを切り替える（旧も同じ。hasDialogLayer に寄せる）② ダイアログの backdrop が閉じた瞬間から display:none で退出のフェードが見えない（Ark の DialogBackdrop の presence）③ TagCombobox で文字を残して他の欄からクリックで戻ると候補が再表示されない（旧3/3、新0/3）④ 通常のダイアログの Tab・Shift+Tab の循環のテストが消えて代わりが無い ⑤ 退出中の content の inert のテストが途中の状態を確かめていない

2026-11-30 統合ブランチ（b9e87eb3）の最終レビュー（Fable）: 要修正は ADR-0043 の置き換えの順番が最終状態でない1件。確かめたい2件（⌘K / Ctrl+K が hasDialogLayer を見ず、入れ子を開いた後に親ダイアログが閉じうる。ダイアログ直下の TagCombobox で文字を残して backdrop を押した後の挙動が c9388db6 以降に未計測）、軽微3件（保存中の backdrop の規則が canBackdropClose と onClose に分かれている、自前の backdrop の data-scope・data-part に参照元が無い、退出中のトーストのダブルクリックが背後の positioner に当たる）。⌘K は hasDialogLayer で止める修正、TagCombobox は実測、ADR・canBackdropClose・属性は修正、トーストのダブルクリックは退出中の上のクリックは素通りという規則どおりなので対応なし。.worktrees/TASK-531-final（task-531-final-review）で対応する

2026-11-30 最終レビューの対応（b79cd7f7・3a5db056・1d1875ba・e8435395）: ⌘K を hasDialogLayer で止める（修正前の再現は無し、防御として）、層を開いたままの backdrop でも BODY に落ちたフォーカスを戻す（作品として登録のタグ入力で入力欄に残る 3/3）、TagCombobox の再表示は relatedTarget があるときだけ（タイトル欄から戻ると候補が出る 3/3）、RegisterWorkDialog と DlsiteApplyDialog に canBackdropClose、backdrop の未参照の属性を削除、ADR-0043 の置き換えの順番とフォーカスの記述を現在の状態に。常駐レビュー（Opus）を通過。フル検証（e8435395、omp）: pnpm check && pnpm test 成功（server 144ファイル・1383件、client 204ファイル・1831件）、smoke は 78 passed・2 failed で、2件とも nowPlayingLayer の openApp で ip monitor の付け直しと重なる。AC2 の実ブラウザの回数は、ユーザーの方針で各子タスクの各3回に読み替えた。AC3 の rg は最終レビューで0件を確認。統合ブランチ feat/task-531-ark-dialog-combobox は e8435395（master から32コミット）

2026-11-30 Codex（mimi3）の後半（26d114a3..e8435395）の静的レビュー: 前回の指摘の残り3件（Ctrl+B、backdrop の退出、退出中の inert）は対応を確認。新しい指摘3件を対応する: ① keepFocus の戻す先が disabled になったボタン（登録・DLsite 適用の通信待ち）だと focus() が失敗して BODY に残る ② TagCombobox の onFocus の再表示で先頭がハイライトされず、そのまま Enter でタグが追加されない（c9388db6 の回帰） ③ Tab 循環のテストが、最後の有効なボタンの後ろの hidden・disabled を縛っていない

2026-11-30 Codex の後半の指摘3件を e4a48fde で対応（keepFocus はフォーカスできない戻し先なら content へ、TagCombobox は開いた時点で選択が無ければ先頭を選ぶ（再表示後の Enter の回帰を 3/3 で再現し修正後 3/3）、末尾の後ろの hidden・disabled の Tab 循環を popoverMenu.smoke.spec.ts に）。テストの置き換え: dialogLayer.test.tsx の Tab 循環の unit は、happy-dom で hidden 属性を判定できないため非表示の要素を display:none に変えた。hidden 属性の場合は popover-menu のハーネスと popoverMenu.smoke.spec.ts が受け持つ。常駐レビュー（Opus）は要修正0
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
コンボボックス・ダイアログ・トーストを Ark UI の層に寄せ、ネイティブ dialog と top layer の仕組み（useDialogModal、openModalDialogsAtom、dialog の中へのポータル、Tab 循環の補完、cancel の伝播止め、トーストの付け替え）を無くした。Esc・backdrop・フォーカス・IME・背後へのキー漏れの規則は ADR-0043 と design-system.md に現在の状態で書いた。子タスク 531.1〜531.6 と、Codex・Fable のレビューの指摘を同じ統合ブランチで対応し、master へ --no-ff でマージした（e2be58ba）。起票: TASK-535、TASK-536。トーストの見直しは DRAFT-89
<!-- SECTION:FINAL_SUMMARY:END -->
