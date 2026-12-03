---
id: TASK-542
title: ツールチップを導入し、操作ボタンの title を置き換える
status: Done
assignee: []
created_date: '2026-11-27 13:58'
updated_date: '2026-12-03 07:37'
labels:
  - ui
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
操作ボタンの説明はブラウザ任せの `title` 属性で、表示までの時間・見た目・キーボードフォーカスでの表示・無効なボタンの理由が不揃い。Ark の Tooltip で新しくツールチップを作り、操作系の `title` を置き換える。

範囲（2026-12-03 合意、案(a)）: 操作ボタン・アイコンボタン・メニューやポップオーバーのトリガー・状態ラベル・無効の理由・補足（約70）。省略テキストの全文表示（WorkRow・WorkTile・FileRow・GroupValue 系など約28）は `title` のまま残す。`title` が別の意味の props（ModalHeader、CoverImg など）は対象外。

見た目（2026-12-03 にモックで合意）:
- `--ink-0` の地、`--paper-1` の文字、角 4px、11px、padding 5px 8px、最大幅 240px（超えたら折り返す）、矢印なし、薄い影。トーストと同じ系統で一回り小さい
- 没入モードの暗い面では地と文字を反転する（テーマ変数で切り替え）
- トリガーから 6px 離す
- ショートカットの割り当てがある操作（Space 再生／一時停止、←／→ 10秒戻る／進む、Ctrl+B サイドバー、Esc 閉じる・通常表示に戻す）だけ、文言の右に kbd 風のキー表示を右寄せで併記する。表示するキーとハンドラのキーは1か所の定義から引き、ずれないようにする

文言（このタスクで整える）:
- 内部の語を出さない（「ソート」は TASK-517.11 で決めたとおり「ソート」のまま。設定画面の「prefix」は画面の用語に合わせる）
- 長文を短く: 保護中の削除不可は「保護中のため削除できません」程度、グリッドの「1:1タイル：…」「元の縦横比：…」は短いラベルに
- 再生ボタンの再開は「続きから 12:34」程度に
- 文言に埋め込んでいた「(Ctrl+B)」「(Esc)」はキー表示へ移す
- 同じ文言が複数面（BarContent・PopupContent・PlayerTransportControls・没入ミニ）で重複しているものは1か所にまとめる

調査で分かっていること（Ark 5.40.0 の zag 1.47.0 のソースで確認）:
- Esc: Ark の Tooltip は dismissable layer のスタックに入らない。表示中の Esc を document の capture 段で `stopPropagation` する（`preventDefault` はしない）。このため `NowPlayingLayer` や `useWorkResultsDismiss` のように window の bubble 段で Esc を受ける処理と、React のハンドラ（インライン編集の取り消しなど）にも Esc が届かなくなる。`closeOnEscape: false` を既定にして、ツールチップは Esc を消費しない。ADR-0043 の「層」の一覧にもツールチップを加えず、この扱いを書く
- 1つの Root を複数のトリガーで共有できる（`triggerValue`）。`IconButton` にツールチップを埋め込むと約47か所に加えて行の中（スキャンの `RowMenu`、`TagPrefixRow`）にも Root と machine ができるので、共有する形を先に設計で決める。ADR の「汎用ラッパーは作らない」「右クリックメニューは一覧に1つ」との整合を取る
- フォーカスで開くのは focus-visible のときだけ。メニュー・ポップオーバーのトリガー上のツールチップが、層を閉じてフォーカスがトリガーへ戻ったときにどう動くかは、実装時に確かめる
- 無効なボタンにはブラウザがポインターイベントを出さないことがある。理由を出すボタン（AddressBar の「ファイルモードはカラム表示のみ」など）はトリガーの置き方を決める
- 遅延は Ark の既定（開く 400ms、閉じる 150ms）
- 音量スライダーの `title` は TASK-541 で外す（このタスクの対象外）
- `getByTitle`／`[title` を使うテストが約43行ある。role・名前・`data-testid` に置き換える
- シークバーのホバー時刻表示は自作のまま
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 範囲(a)の操作系（ボタン・アイコンボタン・層のトリガー・状態ラベル・無効の理由・補足）に Ark の Tooltip が出て、それらの `title` 属性が無くなる。省略テキストの全文表示は `title` のまま
- [x] #2 見た目が説明の合意どおり（濃い小さいチップ・矢印なし・最大幅240px で折り返し、没入モードでは反転）。ホバーは開く400ms・閉じる150ms、キーボードは focus-visible のときだけ開く
- [x] #3 ショートカットの割り当てがある操作だけキー表示が右寄せで併記され、表示とハンドラのキーが1か所の定義から引かれている
- [x] #4 ツールチップは Esc を消費しない。表示中に Esc を押しても、没入モードの終了・検索結果の閉じ・インライン編集の取り消しが従来どおり動く
- [x] #5 無効なボタンでも理由のツールチップが出る。メニュー・ポップオーバーのトリガー上で、層を開閉したあとツールチップが残ったり層と重なったりしない
- [x] #6 文言が説明のとおり整っている（内部の語なし、長文の短縮、続きからの書式、重複文言の集約）
- [x] #7 Root の持ち方を ADR-0043 に、見た目を docs/design-system.md に書く。ツールチップへ置き換えた要素を `getByTitle`／`[title` で引くテストが無くなる（全文表示で残す title を引くものは残してよい）。pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
設計表（2026-12-03、統括承認）: アプリに1つの TooltipHost で Root を共有、IconButton は tooltip/shortcut/disabledReason、無効は disabled のまま、ショートカット定義は shared/lib/shortcuts.ts、closeOnEscape:false はホスト1か所＋lint。未確定点の決定: 没入面と Modal の×には Esc のキー表示を出さない／ColorSwatches は内部キーを表示名（声優・サークル・シリーズ・カテゴリ等の既存の表示名）に対応付けてツールチップに出す／設定画面の prefix 用語はツールチップでも画面の用語に合わせる（ツールチップ以外の文言は対象外）／「ソート」はツールチップで出さない

訂正（2026-12-03）: 「ソート」はツールチップでも「ソート」のまま（TASK-517.11 の決定）。先の『「ソート」はツールチップで出さない』は統括の誤りで取り消し
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
アプリに1つの TooltipHost で Root を共有する Ark のツールチップを導入し、範囲(a)の操作系の title を IconButton・WithTooltip に置き換えた。見た目は濃い小さいチップ（没入面で反転）、ショートカットは shared/lib/shortcuts.ts の定義から右寄せで併記、Esc は消費しない（Host の1か所と lint）。文言を短くし（ソートは TASK-517.11 の決定どおり「ソート」のまま）、全文表示は title のまま残した。設計表を Opus で作り、段階1・段階2 を Opus でレビュー、Fable の最終レビューの指摘（層トリガーの props 継承、作り直しによるフォーカス喪失、hasPointerMoveOpened の残り、トーストの×）を直した。TASK-541 との試しマージ後の木で pnpm check && pnpm test と smoke を確認し、master へ 34556347 でマージ（試しマージと tree 一致）。
<!-- SECTION:FINAL_SUMMARY:END -->
