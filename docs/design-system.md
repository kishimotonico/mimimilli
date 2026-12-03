# デザインシステム規約

レイアウト・機能仕様の正は実装（`client/src/`）。本書は実装からは読み取れない設計意図・規約だけを記す。

## カラートークンの意味づけ

トークン定義の正は `client/src/styles/tokens.css`（oklch）。用途は以下の通り。

- `--paper-0〜4`: 背景・面。0=ページ床、1=カード等の浮いた面、2=hover、3=pressed/行の縞、4=selected
- `--line` / `--line-soft` / `--line-strong`: 罫線。強調度の3段階
- `--ink-0〜4`: 文字色。0=本文、1=セカンダリ、2=キャプション、3=プレースホルダー、4=ごく薄い。`--ink-3`はWCAG AAの4.5:1に届かないため、`::placeholder`と意図的にごく弱い装飾テキスト（空状態の補足・無効化アイコン等）以外の実コンテンツ（見出し・サブタイトル・件数・メタ情報等）には使わない。読ませる文字は最低でも`--ink-2`にする
- `--acc` 系: アクセント（既定は柿色）。soft=淡色背景、line=枠線、ink=アクセント上の文字
- riso 系（`--r-coral` / `-leaf` / `-mustard` / `-plum`）: カバーアートやマルチchミキサーの色分け用。リソグラフ風の彩度
- タグカテゴリ色（`--cv-color` / `--circle-color` / `--series-color` / `--cat-color`）: 構造化タグ（`cv/` `サークル/` `シリーズ/` `カテゴリ/`）を視覚的に区別する専用色。フラットタグには使わない。値の実背景（`--paper-2`、hover時`--paper-3`）の両方で4.5:1以上を満たすよう明度を調整済み。色を変える場合は両背景で計算し直す
- 状態の4区分（`StatusLabel`）: 完了＝`--state-success`、あなたの番（該当なし・失敗など）＝`--state-danger`、作業中＝`--ink-2`、対象外＝色なし。文字色は混ぜずトークンそのものを使い、薄い背景が要るときは `color-mix()` でその場で作る。新しい色トークンは作らない。アイコンは完了＝丸チェック（`I.checkC`）、該当なし＝虫眼鏡×（`I.searchX`）、失敗＝警告（`I.err`）、連携済み＝リンク、未連携＝破線のリンク（`I.linkOff`）
- `--shadow-cover`: カバーアート専用の影（内側ハイライト付き）。通常の面には `--shadow-1/2/pop`、モーダル（`Modal`）には `--shadow-modal` を使う
- 影・暗幕の基底色: `--shadow-ink`（影・暗幕）、`--immersive-ink`（没入モードの暗幕）、`--immersive-text-shadow-ink`（没入モードの文字影）、`--shadow-black`（画像上アイコンの影）。影・暗幕の色はこれらから `color-mix(in oklch, var(--x) N%, transparent)` で透明度を付けて作り、`oklch` を直書きしない
- `--cover-none`: 画像がないカバー枠の斜線パターン（`paper-2` / `paper-3` の縞）。カバーの代わりに枠だけ出す一覧の行で使う
- チェックボックス: アプリ全体で `accent-color` を `--acc` にする（`shell/base.css`）
- `--scrim`: モーダルの暗幕。`--shadow-ink` を透過したもので、モーダルの暗幕にはこれを使う

## テーマとアクセント

ダークテーマは未実装。将来対応する場合はトークンから設計し直す。アクセント色は `--acc` 系トークン（`--acc` / `--acc-soft` / `--acc-line` / `--acc-ink`）だけで全体に伝播し、差し替えクラスは持たない。

## タイポグラフィ

- OSゴシック（`--font-jp`）: 本文・日本語UIの既定書体。`"Noto Sans JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", system-ui, sans-serif`（Windows 11 24H2以降は Noto Sans JP、Mac は Hiragino、Linux 開発環境は Noto Sans CJK JP で描画）
- `Geist`（`--font-sans`）: ブランド表記・操作系コントロールなど非本文
- `JetBrains Mono`（`--font-mono`）: 時刻・件数・メタ情報などの数値表示

### 文字サイズトークン

サイズ・行高は用途別トークンに集約する（`tokens.css` の `--fs-*`/`--lh-*`、Tailwindでは `text-body` 等のユーティリティとして使える）。12px 以下の文字は px 直書き（`font-size: Npx` / `text-[Npx]`）にせず、この6段のいずれかへ丸める。フォントファミリー（`--font-jp`/`--font-sans`/`--font-mono`）とは独立した軸なので、`text-mono` に `font-mono` を組み合わせるなど併用する。値は `tokens.css` を参照し、ここでは用途の対応だけを記す。

| トークン         | 用途                                                 |
| ---------------- | ---------------------------------------------------- |
| `text-body`      | 主要本文（作品タイトル・行の主テキストなど）         |
| `text-secondary` | セカンダリ情報（タグ値・補助テキスト）               |
| `text-caption`   | キャプション・空状態・補足ヒント                     |
| `text-control`   | ボタン・操作ラベル（`--font-sans`と併用）            |
| `text-label`     | セクション見出し・カテゴリラベル（uppercase等）      |
| `text-mono`      | 時刻・件数・パス等の数値/等幅表示（`font-mono`併用） |

13px以上（モーダル見出し・大きい数字表示など）はこのスケールの対象外で、個別に決めてよい。構想モックの寸法に合わせて作る部品（サイドバー・トースト）では、トークンと同じ値はトークンにし、トークンにないモック由来の値（10.5px・11.5px など）だけを、その部品の CSS / tsx に直書きしてよい。スケール外の現在値は、`tokens.css` に無い `text-[Npx]`（`rg 'text-\[\d' client/src`）と CSS の `font-size: Npx`（`rg 'font-size: *[0-9.]+px' client/src/styles`。例外は `sidebar.css`・`Toast.tsx`）で拾える（正は実装）。

## フォーカス表示

操作可能な要素のうち、文字入力ではないもの（`button` / `a` / `[tabindex]` / チェックボックス・ラジオ等の非テキスト系`input`）は `shell/base.css` の共通規則で一律 `2px solid var(--acc)` のリングを表示する。文字入力（`input[type=text]`相当・`textarea`）はキャレットで位置が分かるためアクセント色のリングを出さず、境界線色の弱い変化（`--line-strong`）だけで示す。この境界線表現は `shared/ui/TextInput` の中で1回だけ定義しているため、`border-line` で枠線を持つ通常の文字入力は TextInput を使う。アクティブ編集中を `border-acc` で示すインライン編集欄や、枠線をラッパー側に持つコンテナ型の検索欄など TextInput の形に合わない文字入力は対象外で、各コンポーネントが自分で表現を決める。それ以外に個別コンポーネントで `focus-visible:outline-*` や `focus:ring-*` 等のTailwindユーティリティを重ねて再定義しない。`overflow: hidden` な一覧スクロール域内の行（`.mll-wrow` / `.mle-row`）だけ、リングが切り抜かれないよう `outline-offset` を `var(--focus-ring-offset-clipped)`（-2px）にする例外を個別に持つ。

## スライダー

音量とグリッドサイズは `shared/ui/Slider`（Ark UI の Slider）から出し、5か所とも同じ見た目にする。スタイルは `shell/slider.css`。

- トラック 4px・`--paper-3`、塗り `--acc`、サムは 11px の白丸に `--acc` のリング。ホバーでサム 13px、ドラッグ中は `--acc-soft` のハロー。フォーカスはサムの `:focus-visible` に `--focus-ring`。掴める領域は高さ 18px
- 色は `--slider-track`・`--slider-fill`・`--slider-thumb` などの変数で持ち、没入モードは親（`.mle-nowplaying__immersive-minicontrols-group`）が白系に差し替える
- 無効は `data-disabled` で opacity 0.45、カーソルは not-allowed
- 数値表示は部品に含めず、バーの音量ポップオーバー・ミニプレイヤーのポップアップ・トランスポート・グリッドサイズの4か所だけ隣に置く。没入は数値も `title` も付けない
- キーは矢印で `step`（音量1・グリッドサイズ8）、Shift＋矢印・PageUp/PageDown で現在値から `largeStep`（音量10・グリッドサイズ40）、↑↓ は ←→ と同じ `step`、Home/End で最小・最大。大きい刻みと ↑↓ は Slider が受けて min/max でクランプし、倍数へは丸めない（Zag の既定は largeStep の倍数へ丸まるため）
- サムは `role="slider"` なので、フォーカス中の Space はグローバルの再生・一時停止のまま（`useGlobalShortcuts`）、ミニプレイヤーのポップアップはスライダー上のドラッグで動かない（`usePopupDrag`）

## グローバルショートカット / Escape

再生系のグローバルショートカット（`useGlobalShortcuts`、Space=再生/一時停止、←→=±10秒シーク）とEscapeは、フォーカス位置・ダイアログの有無によって有効範囲が変わる。実装からは読み取りにくい規約なので明記する。

キーの定義は `client/src/shared/lib/shortcuts.ts` が正。ハンドラは `matches`、ツールチップのキー表示は `keys` を読む。

- ダイアログがある間は、フォーカス位置に関わらずグローバルショートカットを全キー無効化する（ダイアログ内でSpaceや矢印キーが背後の再生・seekを変えない）。判定は `hasDialogLayer()`（`layer/layerDom.ts`）で、退出中のダイアログも含み、フォーカスが BODY・content にあるときも止める
- 除外セレクタ（ネイティブ操作を優先する）: `input, textarea, [contenteditable], [role="menu"], [role="listbox"], button, a`。フォーカスがこれらの中にあれば、Web標準どおりその要素自身の操作（テキスト入力・メニュー操作・ボタン活性化等）を優先し、グローバルショートカットは発火しない
- ただし常設プレイヤーの操作ボタン（再生/一時停止・前後トラック・±10秒・ループ・チャンネル入替・速度トリガー・音量トリガー）には `data-player-control` 属性を付与しており、この属性を持つ要素にフォーカスがあるときだけ、Spaceは通常のbutton除外をバイパスして常にグローバルの再生/一時停止に回る（矢印キーは対象外で、通常のbuttonと同じくネイティブ動作優先のまま）。判定は`data-player-control`属性で行い、クラス名の文字列一致やDOM構造の推測には頼らない。ボタン自身のネイティブSpace活性化とグローバル側の再生トグルが二重発火しないよう、preventDefaultでボタンの既定動作を止める
  - 付与した対象: `BarContent`（下部バー）・`PlayerTransportControls`（再生中の層）・`PopupContent`（ポップアップ）・`NowPlayingImmersiveMiniControls`（没入モード）の各再生/一時停止・前後トラック・±10秒・ループ・チャンネル入替ボタン、`PopupContent`の速度トリガー（`mle-ratepill`、速度メニュー項目自体は`role="menu"`配下として除外）、`BarVolumePopover`の音量トリガー
  - 意図的に付与しなかった対象: 停止・展開・折りたたみ・「再生中の作品を表示」等のナビゲーション系ボタン（再生状態を切り替える操作ではないため）、`ABRepeatBar`のA/B地点設定ボタン（再生状態を切り替える連続操作ではなく、その場で状態を確定させる一回限りのアクションのため、標準のSpace活性化のままでよい）
- 再生中の層はEscで閉じる（通常・没入のどちらでも。没入の切り替えはボタンだけ）。開いているポップオーバーとダイアログが先にEscを受け、層は `hasDialogLayer()` が false のときだけ閉じる。
- Escapeはレイヤーごとに一段だけ閉じる。ダイアログ・メニュー・ポップオーバー・コンボボックスのリスト・セレクトは、Ark UI が document の capture 段で Escape を受け、最前面の層から一段ずつ閉じる。
- セレクト（検索の保存ダイアログ）を開いているときの Escape もセレクトだけ閉じ、フォーカスはトリガーへ戻る。
- `TagCombobox` は、リストが開いているときの Escape を Ark UI の層に任せ（リストだけ閉じ、入力は残る）、リストが閉じているときの Escape だけ、自分の入力欄からのものを window の capture で受けて `onCancel`（必須）を呼ぶ。親の層へは伝えない。親の `onEscapeKeyDown` で Escape を止める例外は持たない。
- インライン編集の入力欄（`useInlineEditKeyDown`）は、Escape を自分の入力欄からのとき window の capture で受け、編集の取り消しだけにする（ダイアログは閉じない）。編集していないときの Escape はダイアログが閉じる
- IME変換中のキー（`isComposingKey`、`isComposing` または keyCode 229）は、ダイアログ・メニュー・ポップオーバーでは閉じる・実行に使わない。`TagCombobox` は自分の入力欄からの該当キーをすべて window の capture で `stopPropagation` する（`preventDefault` はしない）。変換の取り消し・確定はIME自身に任せ、リストの開閉・タグ確定・`onCancel`・上の層は動かさない

## 作品一覧・トラック一覧のキーボード操作

作品グリッド（`WorkGrid`）・作品リスト（`WorkListPane`）・トラック一覧（`WorkTrackList`）は共通のキーボード契約に従う。

- roving tabindex: 一覧内の各行/タイルは個別のTabストップにしない。「現在位置」に当たる1件だけ `tabIndex={0}`、他は `tabIndex={-1}` にし、一覧全体でTabストップを1個にする。作品グリッド・作品リストは「選択中の作品（無ければ先頭）」を現在位置にする（選択状態を持つため）。トラック一覧は選択の概念が無いため、初期値は「再生中のトラック（無ければ先頭）」とし、以降は行の`onFocus`で現在位置を更新する（フォーカスされた行がそのまま次のroving対象になる、標準的なroving tabindexの実装）
- 矢印キー: 上下（グリッドは左右も）で隣接する行/タイルへ移動する。移動先へは選択も追従させる（`onWorkSelect`）。グリッドの列移動は `gridNavigation.ts` の `getNextGridIndex`（固定列）/`getNextJustifiedIndex`（ジャスティファイド、隣接行で横位置が最も近いタイルを選ぶ）、リスト・トラック一覧は同じ `getNextGridIndex` を列数1で流用する（Up/Downが±1になる）。Home/Endは各関数が先頭・末尾のインデックスを返す
- 仮想化された一覧（グリッド・リスト）は、移動先が現在描画範囲外にあることがある。`virtualizer.scrollToIndex` でスクロールしてから、対象要素が実際にDOMへ現れるまで `requestAnimationFrame` でフォーカスをリトライする（`shared/lib/focusVirtualItem.ts`）。対象行は `data-flat-index` 属性（`works` 配列でのフラットな位置）で特定する。トラック一覧は仮想化していないため、行のrefへ直接 `.focus()` する
- Enter: その行の主アクション（作品グリッド・リストは再生、`work.status === "ok"` のときだけ。トラックは常に再生）。ダブルクリックも同じ主アクションを呼ぶ（グリッド・リスト共通）
- Escape: 作品グリッド・リストは、選択中の作品があるときだけ選択解除する（`useWorkResultsDismiss`、両者で共有）。ダイアログがある場合（`hasDialogLayer()`）、またはフォーカスが `input`/`textarea`/`[contenteditable="true"]`/`[aria-expanded="true"]` の中にある場合は何もしない（他レイヤーの操作を横取りしない）。一覧の背景クリック（行/タイル以外）でも同じ選択解除を行う

## クラス命名

- `mle-`: Explorer / 共通シェル系（フレーム・カラム・アドレスバー・行など File/Library 共通の骨格）
- `mll-`: Library モード固有（サイドバー・作品行・リッチ詳細・スマートフォルダーのダイアログなど）
- 状態は `is-` プレフィックス: 選択 = `.is-on`（paper-4 背景）、選択+フォーカス = `.is-on.is-focused`（黒地白文字に反転）。行系コンポーネントを追加するときはこのパターンを踏襲する

`client/src/styles/shell/index.css`（および同ディレクトリ配下の分割 CSS）は全規則がカスケードレイヤー内にある。UA要素のリセット（`button` / `input` / `a` / `ul` / `ol` 等）は `@layer base`、`mle-`/`mll-` のコンポーネント規則は `@layer components` に置く。Tailwind v4 のレイヤー順（`theme, base, components, utilities`）により、`@layer utilities`（Tailwindユーティリティ）が `components` より強く効くため、tsx側で `mle-`/`mll-` クラスと Tailwind ユーティリティを併用すると、ユーティリティ側で局所的に上書きできる。レイヤー外に素のセレクタを書くと、レイヤーの規則（unlayered が常に layered に勝つ）で utilities を問答無用で潰してしまうため、セレクタを足すときは必ずどちらかのレイヤー内に置く。

フォント指定とUA要素のリセット（`@layer base` の `button` / `input` / `a` / `ul` / `ol`）は `body` セレクタでスコープする（`.mle-app` ではない）。アプリの DOM は `body` 直下に `#root`（= `.mle-app`）と、`createPortal(..., document.body)` で出すポータル要素しかないため、`body` にスコープしておけば新しくポータルを追加しても個別に打ち消しCSSを書く必要がない。ポータルを新規に追加するときはこの前提を壊さないこと（ラッパー要素にあえて別のフォント・リセットを指定したい場合を除き、何もしなくてよい）。

## 用語

ライブラリからの操作は常に「登録解除」と呼ぶ。ボタン・見出し・確認ダイアログ・トースト・結果文言すべてで統一し、作品については「削除」を使わず「登録解除」と呼ぶ（物理ファイルに言及する文脈を除く。例: 「音声などの物理ファイルは削除されません」）。コンポーネント名にも同じルールを適用する（`HasErrorBulkUnregisterBanner` が実例）。

## Overlay / z-index の現在の階層

実装調査済みの値（正は実装）。

| 要素                                                                                                                                                                     | 層         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| プレイヤー（バー/ポップアップ）                                                                                                                                          | z-index 32 |
| 再生中の層（`.mle-layer`。中身の z-index は層の中で閉じる）                                                                                                              | z-index 34 |
| 層の中・下部帯の背景（`.mle-nowplaying__bg`）                                                                                                                            | z-index 32 |
| 層の中・トランスポート/AB行（`.mle-nowplaying__controls`）                                                                                                               | z-index 33 |
| 層の中・没入モード面（`.mle-nowplaying__immersive`）                                                                                                                     | z-index 40 |
| 層の中・シーク行（`.mle-nowplaying__seek`、没入面より常に手前）                                                                                                          | z-index 41 |
| ダイアログ（`shared/ui/dialog/`。backdrop と positioner。入れ子は DOM 順で後から開いたものが上）                                                                         | z-index 40 |
| メニュー・ポップオーバー・コンボボックスのリスト・セレクト（`menuPanelClass` / `popoverPanelClass`。body へポータル。ポップオーバーの中から開くものはその content の中） | z-index 50 |
| ツールチップ（`shared/ui/tooltip/`。body へポータル。`.mle-tooltip`）                                                                                                    | z-index 60 |
| **グローバルトースト**（`Toast` / `GlobalToast`。Ark UI が最大の z-index を付ける）                                                                                      | **最前面** |

ダイアログは Ark UI の Dialog で、body へポータルし、z-index で重ねる（top layer は使わない）。共通部品は `shared/ui/dialog/DialogLayer.tsx`、外枠（サイズ・角丸14px・1pxの `--line`・`--shadow-modal`・暗幕）と見出し（高さ52px以上、タイトル14px・太字、左右の余白は本文と同じ18pxで左端をそろえる、閉じるは30px角）・フッターは `Modal`・`ModalHeader`・`ModalFooter`、確認は `ConfirmDialog`（`alertdialog`）、画像は `Lightbox`。表の「層の中」の値は再生中の層の重なり文脈の中だけで効き、ルートから見ると 34 なので、ダイアログの 40 と衝突しない。

- 寿命は呼び出し側の `{open && <XxxDialog />}` を `AnimatePresence` で包んで決め、`DialogLayer` が `useIsPresent()` を Ark の `open` に渡す（退出中は content が `inert`）。入れ子のダイアログは親の children の中に、自分の `AnimatePresence` で描く。`AnimatePresence` が無いと開発時にエラーになる
- Escape・×・キャンセル・backdrop の閉じ方は `onClose` 1本に集め、編集中は内側だけ閉じる・保存中は閉じない等の条件は各ダイアログが `onClose` の中で判断する。backdrop だけの条件（保存中）は `canBackdropClose`
- 層（メニュー・ポップオーバー・コンボボックスのリスト・セレクト）を開いたまま backdrop を押すと層だけ閉じ、ダイアログは残る。確認ダイアログは backdrop で閉じない
- 初期フォーカスは `initialFocusEl`（確認はキャンセル、作品編集はタイトル、検索の保存は名前）。指定が無ければ content 自身。閉じたときは開いた元へ戻り、開いた元が消えていれば `fallbackFocus` へ戻る。確認ダイアログ（`alertdialog`）や保存中の backdrop、層を開いたままの backdrop を押しても、BODY に落ちたフォーカスは最後にダイアログの中でフォーカスがあった要素へ戻す
- modal の間、Ark UI はダイアログの外を外側の操作として扱い、body の `pointer-events` を止める。トースト本体の中の操作は `onInteractOutside` で外側として扱わず、ダイアログは閉じない。ダイアログの表示中にトーストへキーボードでは届かない

セレクトは Ark UI の Select（`SmartFolderSelect`、検索の保存ダイアログのフィールド）。トリガーは高さ26px・枠 `border-line`・`rounded-[5px]`・右に `chevD`、文字は入力欄と同じ。パネルはトリガーと同じ幅の `bottom-start` で、`layerPanelClass`・`layerScale` の出入り、項目はメニューと同じ高さ・ハイライトに、先頭のチェック列で選択中を示す。開いたとき現在値をハイライトする。値が空の選択肢（「なし」「「すべて」と同じ」）は、zag が空文字を値として選べないので、部品の中だけで番兵の値に写し、呼び出し側へは空文字で返す。`disabled` はトリガーに付く。

グローバルトーストは Ark UI の Toast で、`client/src/shared/ui/Toast.tsx` の `ToastHost` が body へポータルした group を最前面（Ark UI が最大の z-index を付ける）に出す。ダイアログ（40）・メニュー（50）より上に見え、group は押せず、トースト本体だけが押せる。モーダルのダイアログの上でも本体の操作でダイアログは閉じない（zag が group を dismissable の branch に登録する）。ダイアログの中から Alt+T でトーストへフォーカスは移せない（FocusTrap が戻すので、ダイアログ内の取り消しはマウスで押す。ADR-0043）。

### トーストは GlobalToast で描画し、useToast で出す

`ToastHost`（`shared/ui/Toast.tsx`）を描画する場所は `GlobalToast`（`app/ui/`）1箇所だけに限定する。表示を出したい側は例外なく `useToast`（`shared/ui/useToast.ts`）で出す（`toaster` を直接呼ばない）。要求は `{ message, variant, actionLabel?, onAction?, onDismiss?, dismissOnUnmount? }` の形。

- 発行元（`useToast` の呼び出し）ごとに、通常の通知とエラーの固定 id を持つ。同じ発行元の再発行は、前のトーストを取り除いてから出し直し、寿命も取り直す。エラーは別の id なので、同じ発行元の「元に戻す」を置き換えない
- 優先順位による選択と破棄はしない。同時表示は最大3件で、エラーが出ていても取り消しは並んで出る。あふれた分は破棄せず、先に消えたあとに出る（別々の発行元のエラーが3件たまると、後続は待つ）
- `dismissOnUnmount`（既定true）は発行元のアンマウントでトーストを取り下げるかどうか。ダイアログ内の取り消しのように発行元の生存期間だけ意味を持つものは既定のままでよいが、操作の結果を伝えるだけの通知（例: 作品登録解除の成功）は、発行元が直後の画面遷移でアンマウントされても表示を続けたいため `false` を渡す
- `onAction` を押すとトーストは閉じる（呼び出し側で `dismiss` しない）
- 表示中のトースト本体は Tab の止まり先になる（Ark UI の標準。ダイアログの中を除く）
- `onDismiss` は、寿命・閉じるボタン・Esc で閉じたときに呼ぶ。action・`dismiss`・再発行・アンマウントの取り下げでは呼ばない（呼び出し側の状態を、ユーザーが閉じたときだけ消すため）

### Toast の表示寿命・種別・見た目

見た目は構想モック v13 の `.toast` を参照して決めた（正は実装）。画面下の中央に、`--ink-0` の地・`--paper-1` の文字・角丸8px・11.5px・padding 8px 14px・影 `0 10px 24px -10px`（`--shadow-ink` 16%）で出し、複数のときは8pxあけて縦に積む（新しいものが下）。操作ボタンは `--r-mustard` の太字（`Button` の `quiet` を上書き）、閉じるは `IconButton`（xs・`bare`）。画面下の再生バー（`playerDockBarVisibleAtom` が真で、再生中の層が開いていないとき）が出ているときは、`GlobalToast` が `aboveDock` を渡して再生バーの高さ（`--dock-height`）＋12px、無いときは20pxの高さに置く。モーダル dialog の中へ出るときは再生バーを避けない。出入りは Ark UI の CSS 変数（`--y`・`--opacity`）を 0.2 秒の transition で動かし、下から上へ出入りする。reduced-motion のときは transition を切る（opacity の値は変えず duration を0にする）。

`variant`（`"info" | "success" | "warning" | "error"`）はアイコンの色（`currentColor` / `--toast-success` / `--toast-warning` / `--toast-danger`。暗い地の上で読めるトースト専用のトークン）で成功・警告・失敗を区別する。`error` だけは左に `--state-danger` の3pxの縁も付け、暗い地の中でも区別がつくようにする。
表示寿命は種別ではなくaction有無で決まる： action無しは5秒（`TOAST_AUTO_DISMISS_MS`）、
action付きは10秒（`TOAST_ACTION_AUTO_DISMISS_MS`）で自動的に閉じる。hover中・内部要素への
focus中・ページが隠れている間はタイマーを止め、戻ると残り時間から再開する。`variant="error"` だけは自動消滅
せず、× ボタンでの手動クローズのみとする（エラーは読み落とし厳禁のため）。

## ツールチップ

操作ボタン・アイコンボタン・層のトリガー・状態ラベル・無効の理由・補足は、`title` 属性でなく `shared/ui/tooltip/` のツールチップで出す（Root の持ち方は ADR-0043）。省略テキストの全文表示（作品名・ファイル名など）は `title` のまま。トーストの×は出さない（`tooltip={null}`）。

- 見た目は `styles/shell/tooltip.css`（`.mle-tooltip`）。`--ink-0` の地・`--paper-1` の文字・角 4px・11px・padding 5px 8px・最大幅 240px（超えたら折り返す。改行は保つ）・矢印なし・薄い影。トーストと同じ系統で一回り小さい。トリガーから 6px 離し、下に出して入らなければ反転する
- 没入面など暗い面は `InverseTooltips` で包み、地と文字を入れ替える（明るい地・`--ink-0` の文字）
- ショートカットのある操作（Space 再生/一時停止、←→ 10秒戻る/進む、Ctrl+B サイドバー、Esc 再生中の層を閉じる）だけ、文言の右にキー表示（kbd 風）を右寄せで併記する。没入面の「通常表示に戻す」とダイアログの×には出さない。キーは `shared/lib/shortcuts.ts` から引く
- 遅延は開く 400ms・閉じる 150ms。キーボードは Tab（Shift+Tab）で来たときだけ開く。層（メニュー・ポップオーバー）が開いている間、そのトリガーのツールチップは出ない
- 文言は短く、内部の語を出さない。ソートは「ソート: 追加日（新しい順）」、再生の続きは「続きから 3:21」、無効の理由は「保護を外すと削除できます」程度。見えている文字と同じ文言は出さない（再生ボタンの「一時停止」など）。同じ操作が複数の面にあるプレイヤーの文言は `features/player/ui/playerControlText.ts` から引く

## スキャン画面

タブ一覧の読み込み中・失敗・未スキャン・0件は `ScanListState`（`CollectionStatus` の list）で出す。状態欄の6状態・文言・トーストは [requirements-v4.md](requirements-v4.md) 8.2 に従う。寸法・文字サイズ・色は実装が正で、4タブで次の部品とトークンを共有する。

- 絞り込みチップは `ScanFilterChip`（未登録の「問題あり」「DLsite情報なし」、更新済みの変化の種類）。選択中だけアクセントの面にする
- 一覧見出しは `LIST_HEADING_ROW_CLASS`。行の列は各タブの `layout.ts` の grid を見出しと行で共有する。未登録では見出しの先頭の列に全選択のチェックを置く
- 画像がないカバー枠は `ScanCover`（`--cover-none` の斜線）に統一する。画像があるときも同じ枠でトリミングし、行ごとに大きさを変えない
- 縦タブは Ark UI の `Tabs`（`orientation: vertical`、`activationMode: manual`、`loopFocus`）で `ScanTabsRoot`（`ScanModal` の中）に組む。上下の矢印・Home・End でフォーカスだけが動き、Enter・Space で選ぶ。Tab で列に入ると選択中のタブに止まる。パネルは選択中のタブの分だけ `lazyMount`＋`unmountOnExit` でマウントし、着地が決まるまで（未選択）はタブもパネルも選ばず、200ms までは何も出さず、超えたら読み込み表示を出す。フォーカスできる要素が無い状態で選ばれたパネルは Tab で止まる（Ark の挙動）
- 縦タブの件数は枠を常に確保し、件数の有無で行の高さを変えない。要対応のバッジだけ `--state-danger` 系の色にする
- 一覧の上の帯（未登録のツールバー、更新済みの変化の種類のチップ行）は、載せるものがあるときだけ出し、空の帯は出さない。未登録は「問題あり」チップか「除外済み」があるときに出し、一覧が未スキャンや読み込み失敗でも除外済みがあれば出す。更新済みは件数が分かるとき（スキャンの記録が読めているとき）に出す。読み込み中は件数が分からないので、除外済みのある未登録の帯だけを出す
- ボタン起点のメニューは Ark UI の `Menu` を `shared/ui/menu/` で組む。行の⋮（`RowMenu`）と主ボタンの▾（`SplitButton`）も同じ層の上に組む
  - 部品: `MotionMenu.tsx` の `useMotionMenu`・`MotionMenuRoot`・`MotionMenuTrigger`・`MenuPopup`、`menuStyles.ts` のクラス、`MenuCheckColumn`。別の層を開く項目は `MenuLayerItem`。トリガーは必ず `MotionMenuTrigger` で描く。フックのハンドルが公開するのは `open`・`closeAndReturn` だけ
  - 位置: 常に `strategy: "fixed"`。トリガーを含む領域がスクロールしたら閉じる。ボタンの下（`bottom-end`）か上（`top-end`）に開き、アンカーとの間は6px（`LAYER_GUTTER`。呼び出し側で gutter を書かない）
  - 出入り: 不透明度と scale .96→1 の0.12秒（`layerScale`）。起点は zag が placement から決める `--transform-origin` で、flip しても向きに合う（呼び出し側で origin を書かない）。退出中は `inert`。`data-state` は退出中も `open` のまま
  - 見た目（全メニュー共通）: パネルは角6px・枠 `--line-soft`・`--shadow-pop`・内側余白4px、幅は内容幅で最小180px（再生速度だけ112px）・最大280px。項目は高さ28px・角4px・左右8px・`--fs-body`。ハイライトはホバーもキーボードも `--paper-2`、無効は `--ink-4`。アイコンは付けない
  - 項目の中身: 選択中は左のチェック列（14px）に `--acc` のチェックだけを出す（チェック・ラジオ項目を持つメニューだけ列を確保。背景・太字は使わない）。件数は右端に `--ink-3`・等幅11px。破壊的な項目は常に `--state-danger` で、区切り線（`--line-soft`）の下に置く。小見出しは10px・600・字間 .08em・`--ink-2`
  - 無効: フックの `disabled` を渡す。フォーカスを残したまま、開くキー・ポインターを受けず、`aria-disabled` と `data-disabled` が付く
  - 開く操作の横取り: `useMotionMenu` の `interceptOpen`（`SplitButton` では `interceptMenuOpen`）。閉じているときの開く操作（ポインター・Enter・Space・ArrowDown・ArrowUp）で呼ばれ、true を返すと開かない。メニューの open は制御しない（理由は ADR-0043）。未登録タブの▾が、項目選択を開いているときは閉じるだけにするのに使う
- ポップオーバーは Ark UI の `Popover` を `shared/ui/popover/` で組む。外枠と出入りはメニューと同じで、内側の余白は12px。外枠・退出時の寿命・ポータル先・スクロール監視・IME のキー判定・セレクタと content の登録は `shared/ui/layer/` に集める
  - 部品: `useMotionPopover`・`MotionPopoverRoot`・`MotionPopoverTrigger`・`PopoverPopup`。トリガーは `MotionPopoverTrigger`、無効にするときはフックの `disabled`（メニューと同じ）。親の退出で閉じるときは `closeOnParentExit`
  - 基準: 既定はトリガー。別の要素を基準にするときは `ids.anchor` にその要素の id を渡す（項目選択は `SplitButton` の外枠 `id`）。トリガーの id を `ids.trigger` で渡すときは、要素側の id を宣言的に付ける（パンくずは `Breadcrumbs` の `lastSegmentId`。DOM の id を書き換えない）
  - フォーカス: 戻し先は開く前の要素、切れていればトリガー。確定時は `closeAndReturn` でフォーカスを移してから閉じる。ポップオーバーの中から開くメニューはその Content 内にポータルする
  - タグ追加: `TagAddPopover`（`WorkTagEditor` と `WorkEditTagsField` が共有）。幅260px・`bottom-start`・開いたら入力欄にフォーカス。Esc は Ark UI の層に任せ、リストが閉じているときだけ `TagCombobox` の `onCancel` で閉じる。狭い幅（`WorkTagEditor`）では開く時点でインライン展開に切り替え、トリガーは1つのまま。インラインのパネルは層と同じ枠で、外側の pointerdown と外へのフォーカス移動で閉じる（`useDismissOnOutsideInteraction`）。パネルは `data-layer-host` を持ち、中で開く候補のリストのポータル先になる（リストの操作がパネルの外側扱いにならない）
  - 項目のボタン一覧: ポップオーバーの中に並べるボタン（「＋絞り込み」の1段目、`GroupValueQuickList` の値）は `popoverListItemClass`（高さ28px、ホバーとフォーカスで `--paper-2`）で描く。メニューの項目とは別に持つ
  - ポータルした層の中のイベント: React の木をたどって祖先のハンドラへ届く。層の側では止めない（stopPropagation はネイティブの伝播まで止め、⌘K・Ctrl+B・外側クリックなど window・document のリスナーに届かなくなる）。pointerdown・click・dblclick・keydown のハンドラを持つ層の祖先は `isFromPortaledLayer(event)`（`shared/ui/layer/layerEvents.ts`）で弾く（例: `PlayerDock` の `usePopupDrag`、`BarContent` の本体）。没入表示の面は、`NowPlayingImmersiveMiniControls` のラッパーが自前の stopPropagation（速度ピル自身のクリックにも要る既存の処理）で守っている。グローバルなキー（`useGlobalShortcuts` の Space・矢印）は層の中（`LAYER_CONTENT_SELECTOR`）では動かさない
- フォーカスを残したまま無効にするボタン: `Button` の `softDisabled`（見た目、`aria-disabled`、自分の onClick と Enter・Space だけを無効にする。`disabled` 属性は付けない）。`SplitButton` の主ボタンとスキャンの中止ボタンが使う。Ark のトリガーは `softDisabled` では止まらないので、メニュー・ポップオーバーのトリガーはフックの `disabled` を使う
- フッターは共有の `ModalFooter` に、高さと上線の色（`--line`）だけを上書きする。主ボタンは `md`

要対応は種類・対象・起きていること・推奨アクションの4列。直す種類は `--state-danger`、行方不明は `ink-1` で出す。操作ボタンは推奨アクションの列にだけ置き、対象や起きていることの列には置かない。ID重複の対象は固定幅のラベル（登録済み・未登録）とパスを1行に並べ、ボタンは1つだけで、未登録のパスの先頭の1つを取り込む。パスやファイル名は等幅で出す。

## ナビゲーション

構成と挙動の正は [ADR-0041](adr/0041-library-sidebar-shell-navigation.md)。ライブラリがアプリの本体で、ファイルはトップバーの道具になる。再生中は今の画面に重なる層（`AppRoute.layer`。URL には出さず履歴エントリーの状態に持つ）で、トップバーを残して画面の残りを覆い、層が開いている間はサイドバー・アドレスバー・本文を操作できない（状態は変えない）。入口は再生バーとポップアップの ⤢ と、再生中の作品の「再生画面へ」。再生バーは層の中に出さない。閉じるのは閉じるボタン・Esc（通常・没入のどちらでも層ごと閉じ、没入の切り替えはボタンだけ）・ブラウザの戻る。層は閉じると履歴を1件戻り（続けて閉じても2件戻らない）、戻り先が無いときは置き換えで層を外す。再生していないのに層を持つエントリーに着いたときも1件戻る。層から別の画面（作品詳細・タグの行き先）へ進むと、層の履歴エントリーを置き換える。左の縦アイコン列はなく、ナビゲーションはサイドバー1本とトップバーの道具で組む。

| 画面                 | サイドバー                     | アドレスバーの左端                           |
| -------------------- | ------------------------------ | -------------------------------------------- |
| ライブラリ・作品詳細 | 出す（隠していれば隠したまま） | サイドバーの開閉ボタン、区切り線、戻る・進む |
| ファイル             | 出さない（全幅のカラム表示）   | 「ライブラリへ戻る」、区切り線、戻る・進む   |

サイドバー（`.mll-sidebar`、`features/library/ui/LibrarySidebar`）:

- 幅は 208px 固定。幅の変更はない。背景は `--paper-1`、右辺に `--line`。上から見出し、行、最下部の統計
- 見出しは「ライブラリ」1つ。Geist 10px・600・字間 0.08em・`--ink-2`。総称（スマートフォルダー・項目）は画面に出さない。右端に ＋（追加メニュー）と ✎（編集の状態へ入る）を `IconButton`（xs・20px）で置く
- 行（`.mll-sbrow`）は高さ 29px・左右 8px・角丸 6px、アイコン 15px、名前は 12px の `--ink-1`。hover は `--paper-2`。選択中は `--paper-4`・`--ink-0`・太字で、アイコンと `chev` は `--acc`。グループ分けを持つ行は右端に 12px の `chev`（通常は `--ink-3`）を置く
- 件数（`.ct`）は JetBrains Mono 10.5px・`--ink-2`・tabular-nums。出す行は shared の `showsCount` で決め、条件が空のもの（すべて・ランダム）とグループ分けを持つものには出さない。条件が `hasError` だけの行は赤い丸（`.ct.is-error`、`--state-danger` 地に `--paper-1` の文字、padding 0 6px）で出す。アイコンの引き方は ADR-0040
- 0件のときも行は隠さない（「エラー」も常に出す）。条件が `hasError` だけの行は、0件のとき赤い丸を出さない。ほかの行の0件は件数を出す
- 最下部の統計（`.mll-sidebar__foot`）は「{N}作品 · {N}トラック · {合計時間}」。JetBrains Mono 10.5px・`--ink-2`・上辺に `--line-soft`。取得に失敗したときは「統計の取得に失敗しました」
- 開閉の状態は端末の `localStorage`（`mimimilli:librarySidebarOpen`）に保存し、画面幅では自動で切り替えない。作品詳細でも同じ状態を使う。切り替えはアドレスバー左端のボタン（`SidebarToggleButton`）と Ctrl+B（Mac は ⌘B）。入力欄・テキストエリア・セレクト・contenteditable にフォーカスがあるときと、ダイアログがある間（退出中を含む。`hasDialogLayer()`）は Ctrl+B を受け付けない
- 作品詳細では、選択中の行は元のスマートフォルダー。その行を押すと、保持しているライブラリの状態（スマートフォルダー・グループの値・チップ・検索語・今のソート・seed）のまま一覧へ戻る。別の行を押すと入り直す（チップ・検索語・今のソートを捨てる）
- グループ分けを持つ行はそれぞれ Ark UI の `Popover.Root` を持つ。ホバー約200ms・フォーカス中の ArrowRight で、その行のクイックオーバーレイを右に出す（`GroupValuePopover` の `placement="right"`、値の操作は後述）。

サイドバーの編集（構成と挙動の正は ADR-0041・ADR-0042、見た目は[構想モック v13](https://claude.ai/artifact/7a3AkWuZisApFV6SZAnkg4)を参照して決めた。正は実装）:

- 編集の状態: 見出しの ✎ で入り、見出し右端の「完了」（Geist 10.5px・600・`--acc-ink`）で抜ける。入っている間は ＋・✎ を出さない。行は選択できず、グループ分けの行のクイックオーバーレイも出さない
- 編集の行（`.mll-sbrow.is-editing`、`SidebarEditRow`）: 左からグリップ（`.grip`、`--ink-3`、grab）・アイコン・名前・編集 `.act`・削除 `.act`（22px 角・角丸 4px、hover は `--paper-3`）。「すべて」の削除は同じ幅の空きにする。モバイル幅（768px 未満、`useMediaQuery`）ではグリップを出さずドラッグも登録しない
- 並べ替え: 行全体がドラッグ元で、行の上半分・下半分で前後を決める（hitbox の list-item）。ドロップ位置は自前の線で示す（前: `.is-drop-before` は上辺、後: `.is-drop-after` は下辺に `--acc` の 2px の `inset box-shadow`）。ドラッグ中の行は `.is-dragging`（opacity .35）。ドロップ後に全件の順序を PUT し、画面には先に反映する（失敗したら一覧を取り直す）。保存中は次のドラッグを受け付けない（グリップは残す）
- 追加メニュー（`SidebarAddMenu`）: ＋ の下（`bottom-end`）に出す。上から「「〇〇」を複製」（開いているスマートフォルダー名。絞り込みが無いときだけ）、「グループ分けを追加」、区切り線、小見出し「既定から追加」と今ない既定のテンプレート（無ければ「すべて追加済み」）。外側のクリック・Escape で閉じる。選ぶとダイアログを開く（既定から追加は即作成）。作ったらそのスマートフォルダーを開く
- 編集のダイアログ（`SmartFolderDialog`、`Modal` 620）: 見出し「「〇〇」を編集」「「〇〇」を複製」「グループ分けを追加」と閉じるボタン、名前・条件・グループ分け・（グループ分けがあれば）「〇〇のソート」（〇〇はグループ分けの名前）・作品のソート（なければ既定のソート）、フッターにキャンセル（`Button` の `quiet`）と保存（`primary`）。条件はルート直下の子ごとに `.mll-condrow`（`--paper-2` 地、12px）で、まとまり（or・not(or)）は1行。行の × で外せ、グループ分けも選べる。「すべて」だけは名前・条件・グループ分けを変えられず（× も出さない）、既定のソートに「「すべて」と同じ」を出さない。条件が空のときは「なし（すべての作品）」。保存中は入力欄もすべて無効にし、閉じる・キャンセル・Esc・背景クリックでも閉じられない。保存に失敗したらサーバーの文言をトーストで見せ、同じ下書きのままダイアログを開いておく
- 削除: 確認なしで削除し、トースト「「〇〇」を削除しました」の「元に戻す」で同じ ID・位置に作り直す（作成日時は作り直した時刻）。トーストは既存の `useToast` を使う

トップバーの道具（`.mle-tool`、`shared/ui/ToolButton`）はアイコン15px＋短いラベルで、高さ 28px（アドレスバー内は 26px）・左右 9px・角丸 6px、Geist 11px・500。点灯は `--acc-soft` 地に `--acc-ink`。ファイルボタンとスキャン（ラベル付き。実行中のリングと新しい項目の点はアイコンに重ねる）はトップバーの検索欄の右に置き、ファイルにいる間はファイルボタンが点灯し、検索欄は無効で出す。ファイルから戻る操作は3つで、ファイルボタンをもう一度押す・「ライブラリへ戻る」・ブラウザの戻る。どれで戻っても、ライブラリの状態は保持したまま戻る。再生バーはファイルでも出す。

アドレスバー左端の開閉ボタンは `IconButton`（28px）で、サイドバーを出している間は点灯する（`aria-pressed`）。

## ライブラリ: チップ列・値一覧行・オーバーレイ

方針の正は [ADR-0041](adr/0041-library-sidebar-shell-navigation.md)（チップ・擬似タグは [ADR-0012](adr/0012-library-axis-as-value-browse.md)）。実装からは読み取りにくい規約だけをここに記す。

チップ列（`.mll-tagband`、`FilterChipBand`）は選択フィルタが0件でも常に表示し、末尾の「＋絞り込み」から最初の1件を追加できる。チップは無彩色の地（`--paper-3`）に文字 `--ink-0`、prefix だけ prefix 定義の色で、チップの間の「AND」ラベルは置かない。解除は各チップの × で行い、「すべてクリア」は置かない。チップの表示文字列はグループ分けを問わず常にフルパスで、省略やグループ名の非表示は行わない。ただし組み込みの擬似タグ（`@year/2023`等、`buildFilterTag`の出力そのもの）は内部表現のため、`formatFilterChipLabel`（`libraryPresentation.ts`）で「グループ分けのラベル/値」（例:「追加年/2023」）に変換してから表示する。実タグはこの変換を通しても`tag`のまま変わらない。

チップ列の右端（件数の左）には、検索の保存の操作を控えめな文字ボタン（`.mll-tagband__save`。高さ22px・11px・`--ink-1`・ホバーで `--paper-2`、塗りの強調なし）で出す。行は増やさない。出すものは `saveOffer`（`saveSearch.ts`）が決める。保存先が無い絞り込み（「すべて」・グループ分けを持つスマートフォルダーで、値・チップ・検索語がある）は、しおりアイコン付きの「検索を保存」。「すべて」以外のグループ分けを持たないものでチップを足したかソートを変えたときは「「〇〇」を上書き」と「別名で保存」（アイコンなし）で、検索語だけなら「検索を保存」。値一覧でも出す（絞り込んでいるとき。グループ分けと値のソートを保って保存する）。「検索を保存」「別名で保存」は編集のダイアログと同じ `SmartFolderDialog`（見出し「検索を保存」、名前の初期値は選んだ値、無ければチップの末尾の値を「・」でつないだもの、無ければ検索語）で保存し、既定のソートは、ソートを変えていなければ元の既定のソートを写し（「すべて」からは「「すべて」と同じ」）、変えていればそのソートになる。保存後は新しいスマートフォルダーを開く。上書きはダイアログを経ず、成功したあと同じスマートフォルダーを絞り込みなしで開き直し、「「〇〇」を上書きしました」のトーストの「元に戻す」で条件と既定のソートを上書き前へ PATCH で戻す。サイドバー見出しの ＋ メニューの「今の検索を保存」は絞り込みがあるときに「複製」の代わりに出て、「検索を保存」と同じダイアログを開く。

値の選択操作は入口ごとに行き先が決まる（ADR-0041）。グループ分けの値はチップではなく、スマートフォルダーの中で選ぶ値（`?group=`）で、チップ（絞り込み）とは別に扱う。

| 入口                                   | 主クリック                                       | `Ctrl`/`Cmd`+クリック  | 追加ボタン                   |
| -------------------------------------- | ------------------------------------------------ | ---------------------- | ---------------------------- |
| サイドバーのクイックオーバーレイの値   | その値の作品一覧（`/library/by-cv?group=値`）    | 主クリックと同じ       | あり。今の一覧にチップを足す |
| 値一覧の値（タイル・行）               | その値の作品一覧                                 | 主クリックと同じ       | なし                         |
| パンくずの値の兄弟値                   | 兄弟の値の作品一覧（同じスマートフォルダーの中） | 主クリックと同じ       | なし                         |
| プレビュー・作品詳細・再生中の層のタグ | 「すべて」＋そのタグ                             | 今の一覧にチップを足す | なし                         |
| 「＋絞り込み」の候補                   | 開いている一覧にチップを足す                     | 主クリックと同じ       | なし                         |

`Ctrl`/`Cmd`+クリックで既定の動作を反転するのは、プレビュー・作品詳細・再生中の層のタグだけ。値一覧の値とクイックオーバーレイの値は、`Ctrl`/`Cmd`+クリックでも主クリックと同じくその値の作品一覧へ進む。パンくずの値は、押すと同じ値一覧の兄弟値のドロップダウン（`GroupValuePopover` の `placement="below"`）を開く。

値一覧本体（結果面の `GroupValueRows` / `GroupValueGrid`）にもチップと検索語が効く（ADR-0041）。値と件数は、スマートフォルダーの条件にチップ・検索語をかけた後の作品で数える。値の行に AND 追加ボタンは持たない。`FilterChipBand` の「＋絞り込み」とトップバーの検索欄は作品一覧と同じに出し、グループ分けの名前と件数（「CV 12件」）を右端に出す。絞り込みで0件になったときは作品一覧と同じ「「すべて」で探す」などの操作を出す。

追加ボタンと「＋絞り込み」の追加は `addLibraryTagAtom` を呼ぶ。冪等で、選択済みなら何もしない。選択済みタグを解除しないため、選択済みの行には追加ボタン自体を表示しない。

値一覧の件数（`GET /smart-folders/:id/groups`）の「件数基準」は、呼び出し側が渡す `tags`・`q`・`group` で決まる。サイドバーのクイックオーバーレイは何も渡さない無条件の集計（スマートフォルダーの条件だけをかけた件数）にする。そこから入るとチップと検索語は消えるため、進んだあとの件数と一致する。値一覧本体とパンくずの兄弟値は、開いている一覧の `tags`・`q` 込みの集計にし、値を選んだあとの作品一覧の件数と一致させる。チップを足す入口（「＋絞り込み」）は、開いている一覧の `tags`・`q`・`group` 込みの集計にし、「追加したら何件になるか」を示す。

値行のうち `GroupValueQuickList`（サイドバーのクイックオーバーレイ）は主選択ボタンとAND追加ボタンの2つのフォーカス可能要素を内包する。結果面の `GroupValueRows` / `GroupValueGrid` はAND追加ボタンを持たないため主選択ボタンのみの1要素になる。3コンポーネントとも `role="listbox"` / `role="option"` は使わない。ARIAのoption roleが想定するテキスト相当の内容と、複数のフォーカス可能要素を持ちうる行の構造が合わないため、listboxパターン自体を採らない。行のコンテナは無地の `div`（仮想化の絶対配置ラッパーと責務が重なるため `ul`/`li` は使わない）で、選択状態は実際にフォーカスされる主選択ボタン自身の `aria-pressed` で表す（`WorkTile` の単一ボタンタイルと同じ表現）。3コンポーネントとも roving tabindex で、一覧内の各行を個別のTabストップにせず「現在位置」の1行だけ `tabIndex={0}`、他は `tabIndex={-1}` にする（作品一覧・トラック一覧と同じ規約）。一覧全体でTabストップは1個になり、Tabで一覧へ入ると現在位置の行にフォーカスし、もう一度Tabすると一覧全体を抜ける。矢印キーでの行移動は自前のフォーカス制御で行い、ARIAのlistbox/optionキーボード規約には従わない。移動先を特定する目印は統一されておらず、`GroupValueQuickList` は `data-index` / `data-quicklist-item`、`GroupValueRows` と `GroupValueGrid` は `data-flat-index` を使う。行をまとめるスクロールコンテナ（`.mll-qlist__body` / `.mle-col__list` / `.mll-grid-scroll`）には `role="group"` と `aria-label="{グループ名}の一覧"` を付け、複数のフォーカス可能要素を子に持てる集合として名前だけは伝える。グループ名は各コンポーネントが `groupBy` から自前で `getGroupByLabel(groupBy)` を呼ばず、呼び出し元が `getGroupByLabel(groupBy, tagPrefixes)` で解決した表示ラベルを `groupByLabel` propとして受け取る（tagPrefixesを渡さないと未登録prefixでIDがそのまま支援技術に通知されるため）。サイドバーのグループ分けの行（`LibrarySidebarPanel`）は開くパネルが `menu`/`listbox` いずれのパターンでもないため `aria-haspopup` を持たず、開閉状態は `aria-expanded` のみで表す（disclosureパターン）。

入れ子タグ（スラッシュ複数）の階層表示は名前順ソートのときだけ有効で、件数・総時間ソートではフルパスの平坦表示にフォールバックする（`groupValueHierarchy.ts`）。中間ノードは実際にタグとして存在する場合だけ選択可能な値行（配下の見出しを兼ねる）になり、存在しない場合は選択不可の見出し行になる。「配下を含む絞り込み」は作らない（ADR-0005 §6 の完全一致セマンティクスと衝突するため）。グリッド表示ではタイルの正方形の都合上インデントは付けず、代わりに葉ラベルの上に親パスを小さく添える。

サイドバーのクイックオーバーレイとパンくずの兄弟値は Ark UI の `Popover` で、既存の行ボタンやパンくずの値を `ids.trigger` でトリガーとして登録し、body へポータルする。どちらも開いたら検索欄にフォーカスする。「＋絞り込み」も body へポータルし、グループ分けと値の二段階を一つの `Popover.Root` と `Content` の中で切り替える。初期フォーカスはグループ分けの先頭項目、値を選ぶ段では検索欄に移す。この段で Escape を押すと、層を閉じず直前に選んだグループ分けへ戻る。

サイドバーの `useHoverGroupCoordinator`（`shared/lib/`）は、どの行を開くかとホバーのタイマーを管理する。行からパネルへの斜め移動が別の行を横切っても、セーフトライアングル判定で開閉を横取りしない。外側クリックで閉じる処理は Ark UI に任せ、各行の Root は自分の行が開いているときだけ閉じる通知を反映する。

クイックオーバーレイ（`GroupValueQuickList`）は結果面の値一覧（`GroupValueRows` / `GroupValueGrid`）とデータ取得・ソート・階層化の規則を共有する。パネル内の値行は高さ28pxで、入れ子タグの階層インデントはメイン一覧（14px/段）より狭い12px/段にする。値のソートは、メイン一覧では route の今の値のソート（アドレスバーのソートメニューと list 列見出しが同じ状態を変える）、サイドバーではそのスマートフォルダーの保存済みの値のソート、パンくずの兄弟値では開いているスマートフォルダーの今の値のソートで開く。ポップオーバー内の列見出しでの変更は開いている間だけの一時状態とする。並べ替えはサーバーで行い、入れ子タグのインデントは名前順のときだけ付け、各階層の順はサーバーの順のままにする。

## 作品編集ダイアログ

方針の正は [ADR-0025](adr/0025-source-mutation-projection-read-separation.md)。実装からは読み取りにくい規約だけをここに記す。

タイトル・タグ・関連URLはフィールドごとの保存ボタンを持たず、ダイアログ内でdraftとして編集し「保存」1つでまとめて確定する。dirtyなフィールドだけをPATCHへ含める。フッターは `[閉じる] [保存]` の2ボタンのみ。保存中に背景で正本が変わった場合、dirtyなフィールドだけを衝突として選択（「最新の値を使う」/「自分の編集で上書きする」）に委ね、非dirtyなフィールドは自動で最新へ追従する。

## Motion / cursor

方針の正は [ADR-0014](adr/0014-motion-reintroduction-presence-removal.md)。実装からは読み取りにくい規約だけをここに記す。

- 構造的なモーション（要素の出入り・スライド等）は `motion`（`motion/react`）の `AnimatePresence` で実装する。マウント境界は `{open && <Child />}` の条件レンダーにし、duration・easing・delay は `client/src/shared/ui/useMotionVariants.ts` の variant ビルダーに集約する。**`transition.delay` の直書きは禁止**（reduced-motion 時の 0 化を迂回するため）。delay が要る場合はビルダーのオプション経由にする
- 汎用ラッパーコンポーネントは作らない。共有するのはトークン（variant ビルダー）と規約のみで、各所で motion コンポーネントを直接使う
- 既存ルート要素は直接 `motion.div` 等に置き換える（ラッパー DOM を被せない）。ただし collapse でルート要素に padding/border がある場合は、`overflow: hidden` だけを持つ無地のラッパーを 1 枚だけ被せる
- `layout` / `layoutId` は使わない（カバーが歪むため）。スコープは出退場・opacity・transform・width・height(0↔auto) に限定する
- fade の退出 `position: absolute` は最も近い positioned ancestor を基準にする。fade を使う箇所ごとに祖先が positioned かを確認する
- AP 境界の子はコンポーネントとして切り出し、内部で `useIsPresent()` を呼ぶ。用途は (a) ルート要素への `inert={!isPresent}`、(b) document/window レベルのリスナー（outside click・Escape 等）の退出中解除、(c) 再オープン時の初期フォーカス、(d) Ark UI のダイアログの `open`（`DialogLayer`。退出の開始で閉じる）に限る。フォーカスの戻し先はアプリが決め、Ark UI のポップオーバーとダイアログでは `finalFocusEl` で渡して Ark UI が復帰を実行する。上記以外でフォーカス復帰に `useIsPresent()` を使わない。
- クエリ購読は開閉状態に連動させない（`useXxxQuery(isOpen ? a : null)` のような引数の null 切替をしない）。子がマウントされている間は常に有効な引数で購読する
- `MotionConfig reducedMotion="user"` は transform/layout のみ抑止し、opacity アニメは止まらない。`useMotionVariants` が reduce 時に全 variant の duration/delay を 0 にすることで opacity アニメも実質即完了させる
- メニューとポップオーバーの出入りは `layerScale`、ダイアログは `dialogScale`（0.12s・.96→1）と backdrop の `fade`。`lightboxScale` を使うのは Lightbox だけ。
- hover は短い transition のみで十分。派手な演出は避ける
- 操作不能な要素は `cursor: not-allowed` にする
- 長時間ループするアニメーション（パルス等）は reduced motion 対応を原則とする

## テキスト選択

UI 全体は `client/src/styles/shell/index.css` の `@layer base` で `body { user-select: none }` を既定とする（初回セットアップ画面・`document.body` へポータルするダイアログも含む）。`input` / `textarea` は同レイヤーで `user-select: text` を明示し、入力・IME・フィールド内選択を維持する。

コピー需要のあるテキスト（物理パス、RJコード、エラーメッセージ、CLI 例文、ルートフォルダーパス、作品情報ダイアログ本文など）は `.mll-selectable` を付与するか、既存のパス・警告・エラー用クラス（`.mle-prv__warn-path` / `.mle-fprev__path` 等、`client/src/styles/shell/` 配下 CSS の `@layer components`）で `user-select: text` に戻す。一覧・グリッド・ファイル行のラベルは操作と競合するため選択可能に戻さない。

## アイコン

アイコンは `client/src/shared/ui/Icon.tsx` の `I` レジストリに集約する。呼び出し側は必ず `I.xxx` 経由で参照し、`lucide-react` を直接importしない。ライブラリ選定の経緯は [ADR-0009](adr/0009-icon-library-lucide.md)。

- 一般的な意匠で足りるアイコンは `lucide-react` から取得して `I` に登録する。製品固有の意匠（`ratio11`・`gridJustified`・`loopOne`・`swapLR`・プレイヤー系の塗り表現など、一般カタログに対応がないもの）は自作を維持し、同じ `I` に追加する
- stroke幅（1.5）・`currentColor`・`aria-hidden="true"` はアダプタ層（`Icon.tsx`）で固定する。呼び出し側やベンダー固有propsをこれらの値に触れさせない
- 文字色は `tone`（既定＝ink-1、`muted`＝ink-2でhoverにink-0、`faint`＝ink-3でhover/focusにink-1、`danger`＝hoverで `--state-danger`）で指定し、`className` で文字色を指定しない。無効時は tone に関わらず ink-4
- サイズは `IconButton` のサイズ契約（`sm`/`md`/`lg` = 箱26/30/38px、アイコン14/16/20px）に従う。呼び出し側で独自の数値を散らさない
- SVGは装飾（`aria-hidden`）とし、意味は `IconButton` 側の `aria-label` が担う。名前を持たないアイコン単体での使用を避ける

## ボタン

テキストラベルを持つ操作ボタンは `client/src/shared/ui/Button.tsx` に集約する（アイコンのみのボタンは `IconButton`）。生の `<button>` を都度スタイリングしない。

- サイズは `sm`（既定・26px）/ `md`（34px）/ `lg`（36px）の3段。いずれも `rounded-pill` の錠剤形で統一し、サイズで角丸の形状は変えない
- variantは `primary`（主操作）/ `ghost`（副操作）/ `quiet`（主操作と対になるキャンセル）/ `danger`（破壊的操作の確定、coral塗り＋白文字）/ `danger-quiet`（進行中の操作を止めるだけの中止、coralの淡い背景＋アウトライン）の5種
- `quiet` は「確定操作の隣に並ぶキャンセル」専用。単独で置かれるフッターの「閉じる」（対になる確定操作が無いモーダルの離脱ボタン）は `quiet` にしない。`quiet` は背景が透明でホバーするまでボタンと分かりにくいため、常時可視の背景が要る単独の離脱操作には `ghost` を使う（`SettingsModal` フッターの「閉じる」が実例）
- `danger` と `danger-quiet` は重みが異なる。取り消せない操作の最終確定（`ConfirmDialog` の確定ボタン等）はダイアログ内で最も目を引く必要があるため `danger` を使う。進行中の処理をその場で止めるだけの操作（ツールバー・フッターの「中止」）はより控えめな `danger-quiet` を使う
- モーダルのキャンセルは `quiet`、閉じる（×）は `IconButton` を使う。ヘッダーの×ボタン用に生の`<button>`でアイコンだけを描画しない
- `IconButton` のツールチップは既定で `label` と同じ文言。違う文言（補足）は `tooltip`、キー表示は `shortcut`、無効のときの理由は `disabledReason` で渡し、`tooltip={null}` で出さない。`title` は受け取らない。ボタン以外の要素や `IconButton` を使えない生の要素は `WithTooltip` で包む（層のトリガーの内側に置く順番は ADR-0043）
- `motion.button` 等 `<button>` を直接使えない箇所は、`Button` と同じクラスを `buttonClass(variant, size, options)` から取得して適用する（`ScanSidebar` の AnimatePresence 配下の中止ボタンが実例）
- 破壊的操作の確認ダイアログ `ConfirmDialog` は内部で `Button`（キャンセル=`quiet`、確定=`danger`、いずれも`size="md"`）を使う

## モバイルレイアウト

方針の正は [ADR-0006](adr/0006-mobile-ui-strategy.md)。要点のみ:

- サイドバーはデスクトップ専用で、ボトムタブ化はモバイルに着手するときに考え直す（ADR-0041）
- ブレークポイントは 768px の単一分岐（`tokens.css` のトークンが正）。768px以下は `AppShell` でなく `MobileShell`（ボトムタブ＋ミニプレイヤー）に切り替える設計（[ADR-0006](adr/0006-mobile-ui-strategy.md) 承認済み、`MobileShell` 自体は未実装）
- デスクトップ側コンポーネントに `md:` ユーティリティを散らして畳まない。操作系が異なるものはモバイル用ビューを別コンポーネントとして持つ
- スマホには管理系UI（タグ編集・スマートフォルダー編集・スキャン・設定）を持ち込まない。書き込みは「お気に入り」「あとで整理」タグのトグルのみ

## ブラウザテスト（smoke）の運用

最終確認は目視で行う方針のため、ピクセル比較（スクリーンショット差分）は行わない。`client/tests/smoke/library.smoke.spec.ts`（`pnpm test:smoke` で実行）はスクリーンショットを撮らず、role/text ベースのアサーションで「アプリが壊れていないか」を確認する自動網に徹する。

- smoke が赤いときは常に実際の不具合を意味する。見た目の変更では落ちないよう、対象範囲を撮影せず role/text ベースのアサーションだけで組み立てる
- コンソールエラー・未捕捉例外・4xx/5xxレスポンス・ネットワークリクエスト失敗が出ていないことも各テストの末尾で確認する（`support.ts` の `trackErrors` / `assertNoErrors`）
- レイアウトに関わる変更をするタスクでは、そのタスクの受け入れ条件・完了確認に `pnpm test:smoke` の結果（新規失敗が増えていないか）を含める

## 見送ったUI案

同じ提案を繰り返さないための記録。案と却下理由だけを書く。10件を上限とし、超えたら古いものから削る。復活提案が出なくなった案も削る。

- ファイルモードの折り畳み帯に、ルートから現在地の親までの祖先を背表紙で積み上げる — 見た目が重い。祖先へ戻る導線はアドレスバーのパンくずで足りる
- プレイヤー展開ポップアップの占有高さを測り、グリッド末尾と右ペインにその分の余白を足して重なりを避ける — 画面下の大部分が空いて意味の分からないUIになる
- 作品プレビューを一覧と並ぶレイアウト上の項目にし、狭幅では全幅オーバーレイへ切り替える — 開閉のたびに一覧が組み直されてちらつき、カードの寸法と列数も変わる。全幅の詳細は操作しづらく、狭幅はスマホ向けの画面構成で扱う
- ID重複の「別の作品として取り込む」を、対象の列のパスの右に置く、または登録済みの側にも置く — 説明に近い列にボタンが混ざり、登録済みの側ではどのパスに効くのか分からない。推奨アクションの列に1つだけ置き、未登録のパスの先頭を取り込む
- ライブラリの不正なURLを自動で正当な画面へ戻し、トーストで知らせる — URL として読めない部分は `console.warn` で知らせて既定の画面へ戻し、存在しないスマートフォルダーは何も知らせず「すべて」へ寄せる。どちらもトーストは出さない
