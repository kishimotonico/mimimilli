---
id: doc-13
title: TASK-531.1 段階4（コンボボックス・ダイアログ・トースト）の設計（合意済み）
type: other
created_date: '2026-11-27 18:33'
updated_date: '2026-11-27 18:33'
---
# TASK-531.1 段階4（コンボボックス・ダイアログ・トースト）の設計

状態: 合意済み（2026-11-28）。
対象のバージョン: `@ark-ui/react` 5.40.1（zag-js の combobox・dismissable・focus-trap は 1.49.0）。本番と同じ版で、client/node_modules で確かめた。
根拠: ハーネス（`client/tests/smoke/harness/ark-dialog.tsx`。Ark の Dialog と Combobox はハーネス内の試作で、メニュー・ポップオーバー・`usePresenceLifetime`・`isComposingKey`・`GlobalToast` などは本番の部品）での実ブラウザ計測、zag のソース、本番コードの読み。シナリオは fixture の new-work で、実データ DB は使っていない。計測は agent-browser の実クリックと、CDP の `Input.dispatchKeyEvent`・`dispatchMouseEvent`・`imeSetComposition`。数字は本書に転記済みで、生ログは残さない。
測っていないこと・ソースで確かめていないことは「推測」「未計測」と書く。

## 合意済みの判断

ユーザーの判断:

1. ダイアログの寿命は案B（呼び出し側の `AnimatePresence`＋`useIsPresent()`）にする（AC5。タスクの実装計画の `usePresenceLifetime` から変える）。ADR-0014 原則1（条件レンダーを `AnimatePresence` で包み、退出中は最後の props で描く）の形で、閉じたら消える値で描く確認ダイアログが退出中も文言を保ち、遅延読み込みや重い本文の作り替えが要らない。呼び出し側とテストに `AnimatePresence` の包みが要り、ADR-0014 原則3 を書き換える（§3・§10）
2. トーストは今は Ark の Toast に載せない（AC2・決めること3）。自作の単一ホストを残し、重なりと操作可否だけ直す。ADR-0043 からの逸脱として、理由と見直しの余地を書く（§6）

受け入れた挙動の変化:

3. ダイアログ表示中のトーストは、マウスでは押せるが、キーボードでは届かず、読み上げもされない（AC2。§6）
4. ダイアログ表示中で再生バーが出ているとき、トーストは再生バーの上に出る。今はダイアログの中の下端に出る（§6）
5. ダイアログを閉じた直後（約200ms）に続けて押した Esc は無視され、背後（一覧の選択解除・再生中の層）を閉じない（AC6。§7）
6. タグの候補を Esc で閉じたあと ↓ を押すと、今は2番目、新しい実装では先頭がハイライトされる（AC4。§1）

実装の後にユーザーが確かめること:

7. ダイアログ内のタグの候補の IME（変換中の Esc・Enter）を Windows 実機で（AC4・決めること4。S4.2 の後）
8. ダイアログの出入りの動き（0.12s・.96→1、推測で選んだ値）と、ダイアログを重ねたときの暗さの重なり（AC3・AC5。S4.3a の後）

## 0. 前提

- ユーザー回答（決めること 1・2・4）: 層を開いたまま backdrop を押したら層だけ閉じる（全層共通）。確認ダイアログ（alertdialog）は backdrop で閉じない。ダイアログ内のコンボボックスの IME は、S4.2 の実装後にユーザーが Windows 実機でキー記録アーティファクトを使って確かめる。決めること 3 は「今は Ark の Toast に載せない」（§6）。AC7 の記録はこの項と §6
- 守る方針（TASK-529 で確定したもの）はそのまま: フォーカスは状態を変える側が直後に明示的に移す、body に落ちたのを拾う補正をしない、処理中の操作要素は `aria-disabled`＋ガード、IME 変換中の Esc・Enter で閉じも実行もしない、層の中の自作の Esc 処理は `defaultPrevented` を見る、汎用ラッパーを作らない
- ハーネスはヘッドレスなのでスクロールバーの幅が 0 になる。幅が要る計測だけ `--hide-scrollbars false` とハーネスの CSS で幅を作った
- 本番の呼び出しで `TagCombobox` に `onCancel` を渡さないものは無い（`RegisterWorkDialog` と `TagAddPopover` の2か所とも渡している）
- 本番のポップオーバー（`TagAddPopover`、`GroupValuePopover`、`FilterChipAddButton`、`RegisterFieldsPopover`、`BarVolumePopover`）に、中からダイアログを開くものは無い。§5 の「開いている層」の判定はこれを前提にする

## 1. 確認項目の結果（AC1）

特記がなければ各10回。

### トースト（AC2）

ダイアログを開き、中から本番の `GlobalToast`（`popover="manual"`、action 付き）を出して、実クリックで押した。

| 構成 | 最前面に見える | 操作ボタン・閉じるが反応 | ダイアログが閉じてしまう |
|---|---|---|---|
| 何もしない | 10/10 | 10/10 | 10/10（外側の pointerdown と判定される） |
| `persistentElements` にトーストの host を渡す | 10/10 | 10/10 | 0/10 |
| トーストをダイアログの content の中へポータル（z 70、popover なし） | 10/10 | 10/10 | 0/10 |
| `modal={false}` | 10/10 | 10/10 | 0/10 |

- `popover="manual"` のトーストは、何もしなくても Ark の Dialog の backdrop の上に暗くならずに出る
- 入れ子: A > 確認では、何もしなくても確認の上のトーストを押してどちらも閉じない（alertdialog は外側で閉じず、A は最前面でないので判定されない）。A > B（通常のダイアログ）では、何もしないと B が 10/10 閉じ、`persistentElements` と `modal={false}` は 0/10
- content の中へのポータルは入れ子で成り立たない。A の content の中のトーストは確認の下に隠れ、操作ボタンは 0/10
- `persistentElements` の副作用: クリックでフォーカスが一瞬トーストへ行き、直前のダイアログ内の要素へ戻る（BODY は経由しない）。Tab と `focus()` ではトーストに届かない（6周しても入らない）。host には Ark が `aria-hidden="true"` を付ける。Esc の段は崩れない（確認 > A で 10/10）
- `persistentElements` に渡した要素には、modal の間 Ark がインラインで `pointer-events: auto` を付ける（`@zag-js/dismissable` の `pointer-event-outside.mjs` 58行）。host は画面幅いっぱいの fixed の帯（`Toast.tsx` の `pointer-events-none fixed inset-x-0 w-full`）なので、host を渡すと帯の範囲でダイアログのボタンと backdrop のクリックを奪う（統括の再計測で確認）。§6 で、host ではなくトースト本体を渡す
- `modal={false}` の副作用: Tab 14回でフォーカスがページ側へ出る（トラップが無くなる）。backdrop で閉じなくなる（0/10）
- modal の間は body に `pointer-events: none` が付く。何もしない構成でトーストが押せたのは、トースト本体の `pointer-events-auto` による

### 入れ子のダイアログ（AC3）

- 重なり: 子が上、同じ z の中で DOM 順。暗さは backdrop の重ね掛けで、ページ背景の画素値は 249（なし）→ 157（A）→ 103（A > B）→ 70（A > B > 確認）
- Esc の一段（2層 A > 確認、3層 A > B > 確認）

| Esc の間隔 | 2層 | 3層 |
|---|---|---|
| 待ちなし・setTimeout 0 | 最前面だけ閉じ、下は残る 10/10 | 同じ 10/10 |
| 50ms・100ms | 1回で1段、確認 → A 10/10 | 確認 → B → A 10/10 |
| 実キー（約450ms） | — | 10/10 |

  待ちなしで続けて送った Esc は、閉じかけの同じダイアログに `onOpenChange(false)` を重ねるだけで、2段閉じた試行は 0/10

- backdrop の実クリック: A 単独で A が閉じる 10/10。A > B で B だけ 10/10。A > 確認、A > B > 確認では何も閉じない 10/10
- `preventScroll`: 本番と同じ「ドキュメントがスクロールしない」構成では、開閉で位置・scrollY・body の padding・内側の scrollTop が変わらない 10/10（内側のスクロール領域に 15px のスクロールバーを付けても同じ）。ドキュメント自体をスクロールさせた構成でも、6px・15px とも Ark が `padding-right` で補い、全幅の要素のずれは 0px 10/10。中央寄せの fixed 要素だけが viewport の幅の変化で 7.5px 動いた（15px のとき。本番ではドキュメントがスクロールしないので起きない）

### 重なりの階層

- 本番どおり z 50 のメニュー・ポップオーバー・候補は、z 60 のダイアログの下に隠れる。中心点の `elementFromPoint` がダイアログ側の要素 10/10
- (i) 層を body へポータルしたまま、z をダイアログより上（65）にする: 見える・押せる 10/10。中の操作でダイアログは閉じない。Esc の段（メニュー → ダイアログ、ポップオーバー内のコンボボックス → ポップオーバー → ダイアログ）10/10
- (ii) 層をダイアログの content の中へポータルする（`<dialog open>` に見立てた近似）: 見える・押せる 10/10、Esc の段も (i) と同じ 10/10。overflow:auto・max-height の content の中でもメニューは切れなかった（長い候補リストは未計測）

### 層を開いたままの backdrop

- Ark の既定: メニュー、ポップオーバー、ダイアログ内のコンボボックス、ポップオーバー内のコンボボックスのどれも、ダイアログごと閉じる 10/10
- ダイアログの `onInteractOutside` で、開いている層（`[data-scope=menu|popover|combobox][data-part=content][data-state=open]`）があれば `preventDefault` する: どれも層だけ閉じ、ダイアログは残る 10/10。2回目の backdrop でダイアログが閉じる 10/10。ポップオーバー内のコンボボックスは、ポップオーバーとリストが1回で両方閉じる。ダイアログの判定が層の外側クリックより先に走るので、この時点で層はまだ開いている（ログの順）
- このとき、コンボボックスではフォーカスが BODY に落ちる（10/10）

### コンボボックス（AC4）

形態は5つ: インライン、ページ上のポップオーバーの中、Ark Dialog の中、Ark Dialog 内のポップオーバーの中、ネイティブ dialog の中。

| 項目 | 結果 |
|---|---|
| リスト開の Esc | 全形態でリストだけ閉じる 各10/10。フォーカスは入力欄、850ms 後まで再オープンなし |
| リスト閉の Esc（`onCancel` あり） | 全形態で `onCancel` 1回 各10/10。ネイティブ dialog の `cancel` は 0回。親の `onEscapeKeyDown` で止める方式と、Combobox の window capture の方式の両方で同じ |
| Esc の連打（3回） | インライン・ポップオーバー・Ark Dialog は 0・30・80・160ms、Ark Dialog 内のポップオーバーは 0・30ms で、段を飛ばす・二重に閉じる試行なし 各10/10。Ark Dialog 内のポップオーバーの 80・160ms とネイティブ dialog は未計測 |
| リスト閉の Esc（`onCancel` なし、何も補わない） | ネイティブ dialog だけ閉じない 10/10（zag の入力欄の `onKeyDown` が Esc を常に `preventDefault` する）。Ark Dialog・ポップオーバーは1段閉じる |
| IME（5形態 × リスト開閉 × Esc・Enter × 合成3種 × ガード有無、計1200回） | ガードありで、リスト・入力値・`onCancel`・上の層は動かない 各10/10。ガードなしで動くのは「`key=Escape`・`keyCode=229`・`isComposing=false` の Esc でリストが開いている」ときだけ（リストが閉じる 10/10）。`key=Process`（Windows 実機の IME の形）は、ガードなしでも何も動かない。構成は、リスト閉の Esc を親の `onEscapeKeyDown` で止める方式と、React の capture の `ignoreComposingKey` の併用。§5 で採る window capture の構成では未計測 |
| 変換中の Esc（`key=Escape`・`isComposing=true`）とネイティブ dialog | ガードが `stopPropagation` だけだと dialog の `cancel` が発火して閉じる 10/10。`preventDefault` も呼ぶと閉じない 10/10 |
| 外側クリック | 同じ容器の中の余白ではリストだけ閉じる 各10/10。ポップオーバーの外はリストとポップオーバーが両方閉じる。リスト内の余白では閉じない |
| スクロール | zag の既定では閉じない。`useCloseOnAnchorScroll`（入力欄を基準）で、入力欄の祖先のスクロールで閉じる 各10/10 |
| 候補の規約 | 部分一致・除外・新規作成・先頭ハイライト・矢印の循環・Enter とクリックの確定・確定後に入力が空、が現行と同じ 各10/10。Esc（リスト開）の後の ↓ だけ、現行は2番目、Ark は先頭がハイライトされる |

リストのポータル先は、ネイティブ dialog の形はその dialog の中、ほかは body で測った。zag の既定のままでは規約と食い違う点が4つあり、すべて props とラッパーで解消できた: `openOnChange` に関数を渡すと1文字目で開かない（`true` にする）、一致しない入力が外側クリック・Esc で消える（`allowCustomValue: true`）、スクロールで閉じない（`useCloseOnAnchorScroll`）、`keyCode=229` で `isComposing=false` の Esc で層が閉じる（IME ガード）。

### フォーカスの戻し先と退出中（AC5）

開いた元は、ページのボタン（A）、A の中のメニュー項目（B、`MenuLayerItem`）、ページのボタン（B）、A の中のボタン（確認A）、B の中のボタン（確認B）。閉じ方は Esc・閉じるボタン・backdrop（確認は Esc とキャンセル）。開いた元を消す・消さないの両方で各10回。

- `finalFocusEl` を関数で渡す（開いた時点の要素が接続されていればそれ、無ければダイアログごとの代わりの戻し先）と、全ケース 10/10 で指定の先へ戻った。メニュー項目から開いた B はメニューのトリガーへ戻る
- Ark の既定（`finalFocusEl` なし、Esc）は、開いた元が消えると BODY のまま（最下層のダイアログ、10/10）か、下のダイアログの初期フォーカスの先へ行く。メニュー項目から開いたものは、元があってもトリガーに戻らず A のタイトル欄へ行く
- BODY を経由したのは backdrop で閉じた30回すべて。pointerdown の +14ms にブラウザがフォーカスを BODY へ移し、Ark の復帰が +21〜39ms で戻す（最終は 30/30 正しい）。Esc と閉じるボタンでは BODY 0回
- 入れ子では、最前面を閉じた直後（+8〜16ms）に下のダイアログの初期フォーカスの先へ一度移り、その後（+22〜44ms）指定の先へ移る2段になる。BODY は経由しない
- 復帰の時期: Esc の +4〜57ms。退出の完了は +190〜231ms で、復帰は常に完了より前
- 退出中の content: `inert` 10/10、`data-state` は `open` のまま。+30・+90・+150ms で、閉じるボタンの位置の `elementFromPoint` は背後のページ（30/30）、退出中の入力欄への `focus()` は入らない（30/30）。Esc の 40ms 後に同じダイアログを開くボタンを押すと、退出が取り消されて開き直り、初期フォーカスも正しい（5/5）
- メニュー項目からダイアログを開く: 作品編集（初期フォーカスはタイトル）・確認（キャンセル）とも 10/10 で、クリックの +12〜14ms に指定の要素へ1回だけ移る。メニューの退出に初期フォーカスを奪われない。BODY 0回
- メニュー項目から開いてすぐ Esc:

| 項目クリックから Esc まで | 作品編集 | 確認 |
|---|---|---|
| 0ms（続けて送る） | トリガーへ 7/10、BODY で止まる 3/10 | トリガーへ 3/10、BODY で止まる 7/10 |
| 30ms | トリガーへ 10/10 | 未計測 |
| 60ms | トリガーへ 10/10 | トリガーへ 10/10 |
| 100ms | トリガーへ 10/10 | 未計測 |

  0ms で止まる回は、Esc がダイアログのマウント（+16ms）の直後（+21ms）に届いている。Ark の復帰は呼ばれず（`final-focus-el` のログ 0件）、フォーカスは退出中のメニューの中に残っていて、メニューが消えると BODY になる。原因は §4

### 背後へのキー漏れ（AC6）

window の bubble で Space・←→・Esc を受け、背後の処理（再生、シーク、一覧の選択解除、再生中の層の閉じ）が走ったかを、判定の3案で数えた。今の判定（`dialog[open]`・`:modal`）、ダイアログの content の有無、`data-state="open"` の content の有無。各5回。

| 状態 | 今の判定で漏れた | content の有無で漏れた | `data-state=open` の有無で漏れた |
|---|---|---|---|
| ダイアログ内の入力欄・ボタンにフォーカス（Space・←→） | 0/5 | 0/5 | 0/5 |
| content 自体・BODY・入れ子の確認の上（Space・←→） | 各5/5 | 0/5 | 0/5 |
| 退出中、BODY（Space・←→） | 各5/5 | 0/5 | 0/5 |
| ダイアログを閉じる Esc（どの状態でも） | 0（Ark が `preventDefault`、30/30） | 0 | 0 |
| 退出中に届く2回目の Esc（一覧の選択解除・再生中の層） | 選択解除 10/15、再生中の層 15/15 | 0 | 0 |

今の `dialog[open]`・`:modal` は Ark の Dialog では一度も真にならない。content の有無と `data-state=open` の有無は差が出なかった（退出中も `data-state` は `open` のまま）。

### ダイアログの寿命の方式（AC5）

案A（`usePresenceLifetime`）と案B（呼び出し側の `AnimatePresence`＋`useIsPresent()`）を同じ配線で比べた。表は §3。差は、閉じると同時に値を null にしたときの退出中の表示だけだった。

## 2. 重なりの階層

### 決定

| 要素 | z-index |
|---|---|
| プレイヤー（バー・ポップアップ） | 32（変更なし） |
| 再生中の層（`.mle-layer`。中身の 40・41 は層の重なり文脈の中） | 34（変更なし） |
| ダイアログ（backdrop と positioner） | 40 |
| メニュー・ポップオーバー・コンボボックスのリスト | 50（変更なし） |
| トースト（`GlobalToast` の host） | 60 |

ライブラリは z-index を決めないので、値は共通部品のクラスで持つ。入れ子のダイアログは全部 40 で、DOM 順（後から開いたものが上）に重なる。この値そのものは測っていない。測ったのは「ダイアログ 60 < 層 65 < トースト（top layer）」で、決定は順序が同じ。

### 理由

- 層をダイアログの上に出す方式は (i)（z で解く）にする。実測では (i) と (ii) で見え方・Esc・外側クリック・フォーカスに差が無かったので、本番の構造で決めた
  - `Modal` の外枠は `overflow-hidden` で、本文は内側の `overflow-y-auto` の領域がスクロールする。(ii) で層を content の中へ出すと、content に transform が掛かっている間（出入りの scale）は fixed の配置の基準が content になり、`overflow-hidden` で切れる（推測。出入りの最中に層を開く計測はしていない）
  - (ii) は `layerContainer` に Ark Dialog の分岐を足すことになる。S4.4 では `layerContainer` の dialog 分岐を消す計画で、(i) ならポップオーバーの content への分岐だけが残る
- 値は、層を上げるのではなくダイアログを 40 に置く。並びは (i) と同じで、メニュー・ポップオーバーの `z-50`（`layerStyles.ts`）と、それを前提にした速度メニューなどの記述を変えずに済む。ルートの重なり文脈で 40〜49 を使う要素は今は無い（`rg` で確認）
- 再生中の層の中の没入面（40）とシーク行（41）は、ダイアログの 40 と衝突しない。`.mle-layer` が `position: fixed; z-index: 34` で自分の重なり文脈を作り、中身の z-index はその中で閉じている（`now-playing.css` の冒頭のコメントのとおり）。ルートから見ると没入面もシーク行も 34 の層の一部
- タスク本文の案（ダイアログ 60、トースト 70、層 50 据え置き）は、層がダイアログの下に隠れるので採らない（§1）

### design-system.md の階層表の書き換え案

「Overlay / z-index の現在の階層」の表を次にし、表の下の top layer の段落（設定モーダル〜`useTopmostOpenModalDialog` の説明）を下の段落に差し替える。S4.3a で入れ、トーストの行は S4.5 で z 60 にする（S4.3a の時点では top layer のまま）。

| 要素 | 層 |
|---|---|
| プレイヤー（バー/ポップアップ） | z-index 32 |
| 再生中の層（`.mle-layer`。中身の z-index は層の中で閉じる） | z-index 34 |
| 層の中・下部帯の背景（`.mle-nowplaying__bg`） | z-index 32 |
| 層の中・トランスポート/AB行（`.mle-nowplaying__controls`） | z-index 33 |
| 層の中・没入モード面（`.mle-nowplaying__immersive`） | z-index 40 |
| 層の中・シーク行（`.mle-nowplaying__seek`、没入面より常に手前） | z-index 41 |
| ダイアログ（`shared/ui/dialog/`。backdrop と positioner。入れ子は DOM 順で後から開いたものが上） | z-index 40 |
| メニュー・ポップオーバー・コンボボックスのリスト（`menuPanelClass` / `popoverPanelClass`。body へポータル。ポップオーバーの中から開くものはその content の中） | z-index 50 |
| グローバルトースト（`Toast` / `GlobalToast`） | z-index 60 |

差し替える段落:

> ダイアログは Ark UI の Dialog で、body へポータルし、z-index で重ねる（top layer は使わない）。ダイアログの中から開くメニュー・ポップオーバー・コンボボックスのリストも body へ出し、ダイアログより上の 50 で重ねる。表の「層の中」の値は再生中の層の重なり文脈の中だけで効き、ルートから見ると 34 なので、ダイアログの 40 と衝突しない。Escape・×・backdrop の閉じ方は `onClose` 1本に集め、保存中に閉じない等の条件は各ダイアログが `onClose` の中で判断する。層を開いたまま backdrop を押すと層だけ閉じ、確認ダイアログ（`alertdialog`）は backdrop で閉じない。
>
> modal のダイアログを開いている間、Ark UI はダイアログの外を外側の操作として扱う。トースト本体は `persistentElements` でダイアログの内側扱いにし、押してもダイアログを閉じない。host（画面幅の帯）は渡さない（Ark が `pointer-events: auto` を付け、帯の範囲のクリックを奪うため）。キーボードではダイアログの表示中にトーストへ届かない。

## 3. ダイアログの共通層

### 部品の形

置き場所は `client/src/shared/ui/dialog/`。`Modal`・`ModalHeader`・`ModalFooter` の見た目（サイズ・高さ・角丸・枠・影・暗幕 `--scrim`・見出し・フッター）はそのまま移し、開閉とフォーカスを Ark の Dialog に替える。`useDialogModal.ts`・`focusable.ts`・`openModalDialogsAtom`・`useTopmostOpenModalDialog` は削除する。

- 寿命: 下の「寿命の方式」の案B。閉じる操作は Ark の `open` を false にし、退出中は content に `inert` を付ける
- 入れ子のダイアログは、親の共通部品の children の中に描く（`AnimatePresence` の付け忘れの検知を効かせるため。下の比較表）。表示は Ark が body へポータルするので、children の中のどこに描いても位置は変わらない
- 出入り: backdrop は opacity の `fade`、content は今の `Modal` に出入りが無いので新しく付ける。`menuScale` と同じ 0.12s・.96→1 を使う（推測で選んだ値。モックは作らず、S4.3a の確認でユーザーに見せる）。Lightbox は今の `lightboxScale` のまま
- Esc・×・キャンセル・backdrop はすべて `onClose` に集める（今の `useDialogModal` と同じ）。Ark の `onOpenChange(false)` は `onClose` を呼ぶだけで、閉じるかどうか（保存中・編集中）は今どおり各ダイアログの `onClose` が決める
- `onEscapeKeyDown`: `isComposingKey` なら `preventDefault`（MotionPopover と同じ）
- `onInteractOutside`: `canBackdropClose()` が false なら `preventDefault`。開いている層があれば `preventDefault`（§5）
- `role`: `ConfirmDialog` と未保存の確認（`UnsavedChangesPrompt`）は `alertdialog`。Ark の既定で backdrop では閉じない
- `persistentElements`: トースト本体を返す関数（§6）
- `preventScroll`: Ark の既定（true）のまま。本番ではずれが出ない（§1）
- `initialFocusEl`: 今の `initialFocusRef` の指定をそのまま移す（確認はキャンセル、作品編集はタイトル、検索の保存は名前など）。指定の無いダイアログ（スキャン、設定、作品として登録、作品の情報、DLsite 適用、Lightbox）は content 自身を返す。今の `useDialogModal` が dialog 自身にフォーカスするのと同じで、Ark の既定（最初の tabbable。多くは ×）にはしない。Lightbox は `Modal` を使わないが、`useDialogModal({ onClose })` を直接呼んでいて、今も `<dialog>` 自身にフォーカスしている（`Lightbox.tsx` 14行、`useDialogModal.ts` 37行）。中は画像だけで tabbable が無いので、同じく content 自身にする（Ark の既定でも tabbable が無ければ content へ行くが、指定を揃えて明示する）
- `finalFocusEl`: §4

### 寿命の方式（案B で確定）

ダイアログの寿命は案B にする。メニュー・ポップオーバーの案A と、同じ配線（`initialFocusEl`・`finalFocusEl`・`persistentElements`・`onInteractOutside`）で比べた結果と、決めた理由を残す。

- 案A（`usePresenceLifetime`。タスクの実装計画の方式）: 共通部品が `open` を受け、Root に `present={open || !exitDone}`、内側の `AnimatePresence` で content を出し入れする。呼び出し側は部品を常にマウントして `open` を渡す
- 案B（呼び出し側の `AnimatePresence`＋`useIsPresent()`）: 呼び出し側は今の `{open && <XxxDialog />}` を保ち、その外側に `AnimatePresence` を置く。共通部品は `useIsPresent()` を Ark の Root の `open` に渡す（マウント時は true、退出の開始で false）。`Dialog.RootProvider` の `present` は常に true にする（付けないと `open` が false になった瞬間に Ark が content を外し、退出アニメーションが見えない）

実測の比較（各10回）:

| 項目 | 案A | 案B |
|---|---|---|
| 初期フォーカス（A はタイトル、確認はキャンセル） | 10/10 | 10/10 |
| フォーカストラップ（Tab 10回で外へ出ない、BODY なし） | 10/10 | 10/10 |
| 外側の `aria-hidden`、body の `pointer-events: none` | 10/10 | 10/10 |
| `preventScroll`（ドキュメントのスクロールバー 15px、scrollY 500。全幅の要素の右端・scrollY が不変で、閉じて戻る） | 10/10 | 10/10 |
| 戻し先（A > B > 確認を Esc ×3。開いた元へ、BODY 0） | 10/10 | 10/10 |
| 開いた元が消えたときの代わりの戻し先（Esc、BODY 0） | 10/10 | 10/10 |
| Esc の一段（50ms 間隔）、0ms 間隔で最前面だけ閉じる | 10/10 | 10/10 |
| backdrop（A・A > B・A > 確認・A > B > 確認） | 各10/10 | 各10/10 |
| `persistentElements` のトーストを押して B が閉じない | 10/10 | 10/10 |
| 層だけ閉じる配線（メニュー・ポップオーバー・ポップオーバー内のコンボボックス） | 各10/10 | 各10/10 |
| 退出中（閉じて 40ms 後）の `inert`、内側への `focus()` が入らない、ヒットテストが背後へ抜ける | 10/10 | 10/10 |
| 閉じて 40ms・120ms 後に開き直す（合成クリック。同じインスタンスのまま、初期フォーカス・`aria-hidden`・スクロールの固定が掛かり直す） | 10/10 | 10/10 |
| 閉じると同時に確認の文言を null にしたときの退出中（20・60・120ms）の表示 | 文言が消える 10/10 | 保たれる 10/10 |

退出中の `data-state` はどちらも `open` のまま（閉じて 40ms 後）。

本番に当てはめたときの違い（コード読み）:

| | 案A | 案B |
|---|---|---|
| 退出中の中身 | 閉じた後の props で描かれる。閉じたら消える値で文言を作る確認ダイアログは、退出中に文言が抜ける（実測）。呼び出し側で値を退出の完了まで持ち続ける作りが要る | 外側の `AnimatePresence` が最後の props のまま描くので、何もしなくても変わらない（実測） |
| 閉じている間 | 部品はマウントされたまま。重い本文（作品編集のフックやクエリ）は、開いている間だけマウントするよう分ける必要がある | マウントされない（今と同じ） |
| 遅延読み込み（設定・スキャンの `Suspense`） | 部品を常にマウントするので、閉じていても読み込まれる。避けるには外側にもう1段の出し分けが要る | 閉じている間は読み込まない（推測。Suspense の中での動きは未計測） |
| 呼び出し側の変更（約20か所、確認ダイアログ9か所を含む） | 条件レンダーを `open` の受け渡しに書き換え、値の保持と本文の分割を入れる | 条件レンダーを `AnimatePresence` で包む。ダイアログを描く unit テスト（約11ファイル）も、テスト内の描画を `AnimatePresence` で包む |
| 間違えたとき | `open` の渡し忘れは型で防げる | 外側の `AnimatePresence` を忘れると、退出が無くなり、Ark の `open` が false にならないまま消えるのでフォーカスが戻らない（推測。未計測）。共通部品は motion の `PresenceContext` が無いとき開発時にエラーを投げる |
| 入れ子の付け忘れの検知 | — | 親のダイアログの中で条件レンダーする子（`DlsiteEditor`、`WorkEditTagsField`・`NeedsAttentionActions`・`TagPrefixSettings` の確認など）は、自分の `AnimatePresence` を忘れても親の `PresenceContext` が見えて検知できない。共通部品が children を `PresenceContext.Provider value={null}` で包み（content の motion 要素はその外）、中の子は自分の `AnimatePresence` を持たないとエラーになるようにする。これが効くのは子が親の children の中にあるときだけなので、「入れ子のダイアログは親の共通部品の children の中に描く」を規則にする。今 `</Modal>` の後ろの兄弟に描いている `UnsavedChangesPrompt`（`WorkEditDialog`）は `Modal` の中へ移す。代わりに、ダイアログの中の motion 要素（`exit` を持つもの）はダイアログの退出に連動しなくなる。ダイアログの退出は content ごと消えるので、中の要素が個別に退出する必要は無い |
| メニュー・ポップオーバーとの揃い | 同じ | 違う。メニュー・ポップオーバーは Ark のトリガーを常に描くので部品が常にマウントされ、案Aが自然。ダイアログはすべてアプリの状態から開き、トリガーが無い |

決定: 案B。Ark の振る舞いは両案で同じで、違うのは呼び出し側の作りだけだった。案B は ADR-0014 原則1 の形そのままで、退出中の値の保持・本文の分割・遅延読み込みの迂回を約20か所に入れずに済む。メニュー・ポップオーバーと方式が分かれるが、「部品を常に描くもの（トリガーを持つ層）は案A、アプリの状態から開くもの（ダイアログ）は案B」という規則として書ける。案B は `useIsPresent()` を Ark の `open` に渡すので、ADR-0014 原則3 の書き換えが要る（§10）。

### Lightbox・createPortal

- Lightbox も同じ共通部品の Ark Dialog にする。見た目の枠（`Modal`）は使わず、全面の positioner と画像だけを描く。backdrop で閉じる（今と同じ）
- `RegisterWorkDialog` と `DlsiteEditor` の `createPortal` は削除する。Ark の Dialog が body へポータルするので要らない

### 入れ子の暗さ

backdrop は重ねたまま（二重・三重に暗くなる）にする。今のネイティブ dialog も dialog ごとに `::backdrop` が重なるので見え方は変わらない（推測。今の画素値は測っていない）。最前面以外の backdrop を透明にする作りは入れない。

### 外から閉じる経路

設定・スキャンは、ルートの付け替え（`useRootReconfigurationController` の `closeActiveModal`）で外から閉じられる。中で確認ダイアログを開いていると、親ごと条件レンダーから外れる。案B では親の `AnimatePresence` が親を退出させ、子の確認は親の退出とともに消える（子は自分の `AnimatePresence` の中にいて、その `AnimatePresence` ごと親の木から外れるので、子の `useIsPresent()` は false にならず、Ark の `open` も false にならないまま外れる）。Ark の Dialog がアンマウントで body の `pointer-events`・外側の `aria-hidden`・スクロールの固定を戻すかは未計測。S4.3a で確かめ、残るなら子の確認が親の退出で閉じる配線を入れる。

## 4. フォーカスの戻し先と退出中の扱い（AC5）

### 戻し先の解決

ダイアログの共通部品に `resolveReturnTarget()` を1つ置き、Ark の `finalFocusEl` と、下の「閉じる遷移での移動」の両方がこれを使う（ポップオーバーの `useMotionPopover` と同じ形）。

1. 開いた時点の要素。ダイアログのマウント時（layout effect、同期）に `resolveFocusReturnTarget(document.activeElement)` で記録する。メニューの中ならトリガー、ポップオーバーの中ならその戻し先になる（今の `useDialogModal` と同じ関数）。接続されていて `inert` の中に無ければそれを返す
2. それが無ければ、ダイアログごとに宣言した代わりの戻し先（共通部品の prop `fallbackFocus: () => HTMLElement | null`）
3. どちらも無ければ null（Ark の既定に任せる）

Ark の既定のままにしない理由: 開いた元が消えると BODY か下のダイアログの初期フォーカスの先へ行き、メニュー項目から開いたものはトリガーへ戻らない（§1）。

`fallbackFocus` を宣言するのは、開いた元が確定で消えうるダイアログ。候補（コード読み、S4.3b で確かめて確定する）:

| 箇所 | 開いた元が消える場面 |
|---|---|
| `WorkDetail.tsx` の登録解除の確認 | 登録解除で詳細ごと消える |
| `FilePreviewWorkActions.tsx` の登録解除・付け替えの確認 | 確定でプレビューの操作が入れ替わる |
| `HasErrorBulkUnregisterBanner.tsx` の確認 | 確定でバナーが消える |
| `NeedsAttentionActions.tsx` の確認2か所 | 確定で要対応の行が消える |
| `TagPrefixSettings.tsx` の削除の確認 | 確定で行が消える |
| `WorkTagEditor.tsx`・`WorkEditTagsField.tsx` のタグ削除の確認 | 確定でタグのチップが消える |

### 閉じる遷移での移動（開いてすぐ Esc の BODY）

開いてすぐ閉じると Ark の復帰が呼ばれない件は、閉じた後に BODY を見つけて拾う保険ではなく、閉じる遷移そのものでフォーカスを移す形で扱う。

- 原因（zag のソースで確認）: Ark の Dialog の復帰は `@zag-js/focus-trap` のトラップが受け持つ。`trapFocus` はトラップの作成と `activate()` を `raf` の中で行い、閉じるときの `destroy` は作成済みのトラップを `deactivate()`（`returnFocusOnDeactivate` で復帰）して `raf` を取り消すだけ（`dist/index.mjs` 4〜27行）。マウントから次のフレームまでに閉じるとトラップが作られておらず、復帰が走らない。そのときフォーカスは、開く操作をしたメニュー（`MenuLayerItem` はフォーカスを戻さず閉じる）の退出中の content に残っていて、メニューが消えると BODY になる
- 決定: 共通部品が、自分の `open` が true → false になる遷移（layout effect、同期）で、`document.activeElement` が「自分の content の中」「BODY」「接続されていない」「`inert` の中」のどれかなら、`resolveReturnTarget()` の先へ `focus({ preventScroll: true })` する。それ以外（ユーザーや他の処理がすでに外の操作できる要素へ移した）なら動かさない。トラップが動いていれば後から Ark の復帰（`finalFocusEl`）が同じ先を返すので、何も変えない
- これはポップオーバーの `closeAndReturn`（状態を変える側が、閉じる前に戻し先へ移す。doc-11 §4）と同じ考え方で、TASK-529 で決めた「状態を変える側が直後に明示的に移す」の適用。退出の完了やフレームを待って BODY を検知する補正ではない。AGENTS.md の「フォールバックを足さない」は後方互換のための旧経路を残さないという方針で、これは戻し先の確定処理なので当たらない
- 頻度と代償: 人の操作では項目のクリックから Esc まで 30ms 未満はまず起きない（推測）。ただ起きるとフォーカスがどこにも無くなり、キーボードで操作が続けられない。追加は共通部品の1か所（数行）で、Ark の復帰と同じ関数を使うので経路は増えない。代償が小さいので入れる
- 試作はしていない。0ms の Esc で BODY に止まらないこと、トラップが動いた後の通常の閉じで2回移さないこと（同じ先なので focusin が増えないこと）を S4.3b で測る

### 入れ子の2段の移動

下のダイアログの初期フォーカスの先へ一度移ってから戻し先へ移る2段は、受け入れる。原因はフォーカストラップの積み重ねで、上のトラップが外れると下のトラップの `unpause` が `commitInitialFocus` で初期フォーカスの先へ移す（`@zag-js/focus-trap` の `focus-trap.mjs` 17〜21行・267〜281行）。その後に上のダイアログの `finalFocusEl` が指定の先へ移す。BODY は経由せず、最終は正しい（§1）。閉じる遷移での移動を入れても、トラップの再開がその後に動くので2段は残る。経由する要素は下のダイアログの初期フォーカスの先（タイトル欄・名前欄・キャンセル・content 自身）で、フォーカスだけで状態を変える要素は無い（コード読み）。

### backdrop で閉じたときの一瞬の BODY

backdrop で閉じると、pointerdown の +14ms に BODY へ移り、+21〜39ms で戻し先へ戻る。ADR-0043 の「フォーカスできない領域のクリックでは、ブラウザの既定動作が mousedown でフォーカスを body へ移してから Ark UI がトリガーへ戻す」例外と同じ扱いにして受け入れる。

- 理由: 原因は同じブラウザの既定動作で、ダイアログの側では防げない。最終の状態は 30/30 で正しい。BODY にある間に打たれたキーも、ダイアログの退出中は §7 の判定で背後へ漏れない
- 違い: メニューのときは約10ms で focusin も出なかったが、ダイアログでは約14〜39ms と少し長い。ADR-0043 の例外の記述に、ダイアログの backdrop も含めて書き直す

### 退出中

- 復帰は退出の完了を待たない（Ark の既定のまま。Esc の +4〜57ms で、完了の約150〜200ms 前）
- 退出中の content は `inert`（`useIsPresent()` から）。退出中のクリックは背後の要素へ素通しになり、同じダイアログを開くボタンを押せば退出を取り消して開き直る（5/5 で破綻なし）。ADR-0043 の「退出中のポップアップの上をクリックすると、inert を素通りして背後の要素に当たる。これは意図どおり」と同じ扱い
- 退出中のダイアログは、背後へのキー漏れの判定では層として扱う（§7）

### メニュー項目から開くときの競合

`MenuLayerItem` から開くダイアログは、初期フォーカスがメニューの退出に奪われない（10/10）。追加の手当ては要らない。開いてすぐ閉じる場合は上の「閉じる遷移での移動」で扱う。

### 層だけ閉じた backdrop の後のフォーカス

backdrop で層だけ閉じたあと、コンボボックスではフォーカスが BODY に落ちた（§1）。メニュー・ポップオーバーの戻り先は測っていない。

- 案: 範囲を「ダイアログの backdrop を押して層だけ閉じたとき」に絞り、層の戻し先（コンボボックスは入力欄、メニューはトリガー、ポップオーバーは開く前の要素）へ移す。コンボボックスは、入力欄がダイアログの content の中にあり、押した先がその content の外（backdrop）でフォーカスできないときだけ、閉じた直後に入力欄へ移す。それ以外の外側クリック（右ペインのインラインで余白を押すなど）は今どおり BODY に落ちるのに任せる
- 未計測の懸念: mousedown の既定動作（BODY へ移す）が、閉じる処理の後に来ると移した先が打ち消されうる。メニュー・ポップオーバーは Ark の復帰がそれぞれの戻し先（メニューはトリガー、ポップオーバーは開く前の要素）へ戻すので手当て不要と見ているが、これも未計測
- 期待する挙動（S4.3b の AC5）: ダイアログの中で層を開いたまま backdrop を押して層だけ閉じたとき、フォーカスはダイアログの中に残り（コンボボックスは入力欄、メニューはトリガー、ポップオーバーは開く前の要素。ADR-0043 のポップオーバーの戻し先の規則）、BODY に残らない。実現方法（上の案の閉じる遷移での明示的な移動か、Ark の既定の復帰か）は、S4.3b の実装で層ごとに測って選ぶ

## 5. Esc と backdrop の規則

### Esc

- ダイアログの Esc は Ark の dismissable layer に任せる。入れ子は最前面だけが閉じる（§1）
- コンボボックスのリスト開の Esc は Ark の層に任せ、自前の処理を書かない
- リスト閉の Esc は Combobox の中で処理する。window の capture で keydown を受け、対象が自分の入力欄・`Escape`・変換中でない（`isComposingKey`）・リストが閉じている、をすべて満たすときだけ `preventDefault` と `stopPropagation` をして `onCancel()` を呼ぶ。window の capture は zag の document の capture より先に走るので、上の層は Esc を受けない
  - 親の `onEscapeKeyDown` で Esc の持ち主の印を見て `preventDefault` する方式も同じ結果（各10回）だったが、印と判定をダイアログとポップオーバーの共通部品の両方に持たせることになる。window の capture なら、リストの開閉を知っている部品の1か所で済む
  - `onCancel` は必須の prop にする。本番の呼び出しはすべて渡していて、渡さない場合の「上の層へ Esc を通す」ための `stopPropagation` の補い（ネイティブ dialog で要った）は入れない
  - タグのポップオーバーの `onEscapeKeyDown: preventDefault` の例外は要らなくなり、削除する
- IME のガードも Combobox の中の window の capture に置く。自分の入力欄からの、`isComposingKey` のキー（Esc・Enter に限らず全部。実機の変換中のキーは `key=Process`）を `stopPropagation` する。`preventDefault` は呼ばない
  - ネイティブ dialog の中で `key=Escape`・`isComposing=true` の Esc が `cancel` を起こす件は、`preventDefault` を足せば防げた（10/10）。ただし Windows 実機の IME の変換中のキーは `key=Process`（keyCode 229）で、このガードの対象になる。変換中のキーの既定動作を止めると、IME 自身の変換の取り消しを壊すおそれがある（推測）。この件はネイティブ dialog がある S4.2 の間だけで、今の `TagCombobox` も変換中の Esc は素通しにしているので、悪化ではない。Ark の Dialog になれば `onEscapeKeyDown` の `isComposingKey` で止まる
  - アプリ全体で1つのガードにする案は採らない。window の bubble で受ける `useGlobalShortcuts` などにも掛かり、測っていない
- 層以外で Esc を受ける処理（一覧の選択解除、再生中の層）の判定は §7

### 層を開いたままの backdrop（全層共通）

- ダイアログの共通部品の `onInteractOutside` で、開いている層があれば `preventDefault` してダイアログを残す。層は Ark の外側クリックでそれぞれ閉じる。2回目の backdrop でダイアログが閉じる
- 「開いている層」は `layer/layerDom.ts` の `OPEN_LAYER_SELECTOR`（`:not([inert])`）に、コンボボックスの content（`[data-scope="combobox"][data-part="content"]`）を足したもので、document 全体で引く。計測は `[data-state="open"]` で行ったが、本番の層は退出中も `data-state` が `open` のままなので、退出中を除くには `inert` を見る（S4.3a で確かめる）
- この判定は次の2つを前提にする。ADR-0043 の依存点に書く
  - ダイアログの外側の判定が、層の外側クリックの処理より先に走る（計測のログの順。Ark はこれを保証していない）
  - modal の間に開いている層は最前面のダイアログのものだけ。Ark は保証しないが、本番のポップオーバーには中からダイアログを開くものが無く（§0）、ダイアログを開くとフォーカスが移ってメニュー・ポップオーバーは閉じる
- ポップオーバーの中のコンボボックスでは、1回の backdrop でポップオーバーとリストが両方閉じる。ダイアログより上の層をすべて閉じる、という規則として受け入れる（ポップオーバーの外側クリックで中ごと閉じる TASK-529.2 の決定と同じ向き）
- 確認ダイアログは backdrop で閉じない（Ark の既定。配線なし）
- 閉じた後のフォーカスは §4 の「層だけ閉じた backdrop の後のフォーカス」

## 6. トースト

### ダイアログ表示中に押せるようにする手当て

`persistentElements` にトースト本体（`ToastContent` のルートの `motion.output`）を返す関数を渡す。host（画面幅の fixed の帯）は渡さない。

- 理由: 押せて閉じない（10/10）、入れ子でも成り立つ、フォーカストラップと Esc の段に副作用が無い。content の中へのポータルは入れ子で隠れ、`modal={false}` はトラップと backdrop の閉じを失う
- 本体を渡す理由: Ark は `persistentElements` の要素に modal の間インラインで `pointer-events: auto` を付ける（`pointer-event-outside.mjs` 58行）。host を渡すと、帯の範囲（画面幅×トーストの高さ）でダイアログのボタンと backdrop のクリックを奪う。本体はもともと `pointer-events-auto` で、範囲もトーストの矩形だけ
- Ark は外側の判定で `exclude` を pointerdown のたびに呼ぶ（`dismissable-layer.mjs` 52〜56行）ので、ダイアログを開いた後に出たトーストも、その時点の本体が返れば内側扱いになる。トーストが無いときは null を返す
- 本体の取り出し: `Toast.tsx` が今表示中の本体の要素を返す関数を公開し、ダイアログの共通部品がそれを使う。DOM のセレクタで探さない
- 副作用の扱い
  - ダイアログ表示中はキーボードでトーストに届かない。受け入れる。トーストの操作（元に戻すなど）はマウスで押せ、error のトーストはダイアログを閉じたあとも残る。今のネイティブ dialog では dialog の中にポータルしていたので Tab で届いていた（変わる点）
  - Ark が `aria-hidden="true"` を付け、ダイアログ表示中のトーストはスクリーンリーダーに読まれない。スクリーンリーダーは使わない前提なので受け入れる
- 本体を渡す構成そのものは未計測（計測は host を渡した構成）。S4.3a で確かめる

### 位置

ダイアログ表示中も、表示していないときと同じ規則で置く。再生バーが出ていれば（`aboveDock`）その上、出ていなければ下から20px。今の「ダイアログの中に出るときは再生バーを避けない」はやめる。

- 理由: トーストがダイアログの有無を知る必要が無くなり、`openModalDialogsAtom` を消せる。ダイアログ表示中の再生バーは暗幕の下にあり、その上にトーストが出ても隠れるものは無い

### 段階の分け方

- S4.3a: Toast から `useTopmostOpenModalDialog` による付け替えを消し、常に body へ `popover="manual"` のまま出す。共通部品の `persistentElements` にトースト本体を渡す
- S4.5: top layer（`popover="manual"`・`showPopover`）をやめ、z 60 の fixed の host にする。`showPopover` のモック・スパイを全テストから消す。Ark の Toast に載せるかの結論もここで反映する

### Ark の Toast に載せるか

決定: 今は載せない。自作の単一ホスト（`GlobalToast`＋`Toast`）を残し、重なりと操作可否だけを直す。Ark の Toast は試作していない。理由は下のとおり。

- 優先順位と破棄の規則（単一スロット、error > action > notice、選ばれなかった要求は即時破棄して `onDismiss`）は Ark の toaster のキューの考え方と合わない。載せても `pickToastRequest` を前段に残し、toaster へは常に1件だけ流す形になる
- Ark に任せられるのは寿命タイマーと hover・focus の一時停止くらいで、今の `useAutoDismissTimer` とテストがすでに持っている
- 出入りは motion の `fadeSlideUp`（reduced-motion でも opacity を止めない）で組んでいる。Ark の Toast は自分の presence と `data-state` で消す時期を決めるので、motion の退出と2つの時計を合わせる配線が要る（推測）
- ダイアログの上で押せるかは Ark の Toast でも同じ問題で、toaster の group も body にあるので `persistentElements` が要る（推測）
- ADR-0043 の「トースト: 自作の実装からの載せ替え」からの逸脱になるので、S4.5 で ADR に次を短く書く: 今は載せない理由（優先順位と即時破棄の規則が toaster のキューと合わず、載せても前段の選別が残って得るものが薄い。motion の出入りと寿命の仕組みが二重になる）と、ライブラリを活かしてより簡素にできる形が見えたら見直す余地があること

## 7. 背後へのキー漏れ（AC6）

### 判定

`layer/layerDom.ts` に、ダイアログの content のセレクタ（`DIALOG_CONTENT_SELECTOR = '[data-scope="dialog"][data-part="content"]'`）と、判定の関数 `hasDialogLayer()`（document にその要素が1つでもあれば true）を置く。開いている・退出中を問わず true になる。`data-state` は見ない（退出中も `open` のままで、ADR-0043 は `data-state` を条件に使わないとしている）。

3か所をこの関数に寄せる。

| 箇所 | 今の判定 | 置き換え |
|---|---|---|
| `useGlobalShortcuts` の `isShortcutBlocked` | `dialog[open]` | `hasDialogLayer()` |
| `useWorkResultsDismiss` の Esc | `dialog[open]`、target の `closest('dialog, [role="dialog"]')` | `hasDialogLayer()` と、target が `LAYER_CONTENT_SELECTOR` の中なら何もしない包含の判定。ポップオーバー（`role="dialog"`）の中の Esc は、開いている間は Ark が処理して `defaultPrevented` になるが、退出中は Ark が処理しないので、包含の判定を残す |
| `NowPlayingLayer` の `handleEscape` | `:modal` | `hasDialogLayer()` |

- Esc の `defaultPrevented` の判定は残す。ダイアログを閉じる通常の Esc は Ark が `preventDefault` するので、こちらで止まる（30/30）。`hasDialogLayer()` が止めるのは、退出中に届く2回目の Esc と、BODY・content にフォーカスがあるときの Space・矢印
- 退出中の約200ms は、背後の Esc（一覧の選択解除・再生中の層の閉じ）も効かない。ダイアログを閉じた直後に続けて押した Esc は無視される。背後まで閉じてしまう方が害が大きいので、受け入れる
- 再生中の層（`layerAtom`）の判定はダイアログと別の系統なので変えない

### `LAYER_CONTENT_SELECTOR` と分ける理由

- `LAYER_CONTENT_SELECTOR` は「キーの target がメニュー・ポップオーバーの中か」を見る包含の判定で、ショートカットの例外（層の中のキーは層に任せる）に使う
- `hasDialogLayer()` は「ページにモーダルのダイアログがあるか」を見る存在の判定で、フォーカスの位置に関係なく全キーを止める
- ダイアログを `LAYER_CONTENT_SELECTOR` に足すと target の包含の判定にしかならず、フォーカスが BODY やダイアログの外にあるときの漏れ（§1）が残る。2つは `layerDom.ts` に隣り合わせで置き、違いを1行のコメントで書く

### テスト

- `NowPlayingLayer.test` の `:modal` のモックは、DOM にダイアログの content の要素を置く形にする
- smoke の `dialog[open]` のロケータは、Ark の content（`role="dialog"`・`alertdialog`）にする
- 退出中の2回目の Esc と、BODY にフォーカスがあるときの Space が背後へ漏れないことを、smoke に1本足す

## 8. タスク本文の「設計で決めること」への答え（索引）

| 項目 | 答えのある節 |
|---|---|
| 重なりの階層の値 | §2（ダイアログ 40、層 50、トースト 60） |
| 退出中のダイアログの扱い | §4「退出中」、§7（層として扱い、`inert`） |
| Lightbox も Ark Dialog にする | §3（する） |
| コンボボックスのリストの退出 | `layerScale`（メニュー・ポップオーバーと同じ） |
| `createPortal` の削除 | §3（2か所を S4.3a で削除） |
| ダイアログ表示中のトーストの位置 | §6 |
| ADR-0043 | §10（追記ではなく書き換え） |

## 9. 子タスク案の書き直し

S4.2〜S4.5 の「S4.1 で決めた〜」を具体の挙動にした文案。範囲・対象外・依存は今の子タスク案のままで、変えるところだけ書く。S4.3 は2つに分ける。並びは S4.2 → S4.3a → S4.3b → S4.4。S4.5 は S4.3a のあとで、S4.3b と並行できる。各子は、変えた範囲の ADR-0043（§10）と design-system.md を同じ子で書き換える。

### S4.2 と S4.3 は分けたままにする

ネイティブ dialog の中の Ark Combobox は、`onCancel` で補う形で、リスト開・閉の Esc の一段が壊れなかった（各10/10、`cancel` の二重発火なし）。`onCancel` なしで閉じない件は、`onCancel` を必須にすることで起きなくなる。よって分けたままでよい。

### S4.2 TagCombobox

説明への追記: 開閉は `open` を制御し（`wantOpen && 候補あり`）、Ark の props は `inputBehavior: "autohighlight"`、`selectionBehavior: "clear"`、`allowCustomValue: true`、`openOnChange: true`、`positioning` は `layerPositioning`。リストのポータル先はメニューと同じ `layerContainer` に従う（ネイティブ dialog の中ならその dialog、ポップオーバーの中ならその content、それ以外は body）。z 50 はメニューと同じクラス。`onCancel` は必須にする。`layerDom.ts` の `OPEN_LAYER_SELECTOR` にコンボボックスの content を足す（S4.2 の間は `useDialogModal` の backdrop のガードが、S4.3a からは Ark Dialog の `onInteractOutside` が使う）。

注記（差し替え）: AC5 の backdrop は「層だけ閉じる」（全層共通）。S4.2 の時点のネイティブ dialog では、`useDialogModal` のガードが上の `OPEN_LAYER_SELECTOR` で効く。

受け入れ条件の差し替え:

3. IME 変換中のキーで、リストも入力も `onCancel` も上の層も動かない。判定は `isComposingKey`（keyCode 229 を含む）で、Combobox の中の window の capture で、自分の入力欄からの該当キーをすべて `stopPropagation` する（`preventDefault` はしない）。CDP 合成（`key=Process`・keyCode 229、`key=Escape`・keyCode 229・`isComposing=false`、`imeSetComposition` 中の Esc・Enter）で、ネイティブ dialog の中・ポップオーバーの中・インラインで各10回。ただしネイティブ dialog の中の `imeSetComposition` 中の Esc（`key=Escape`・`isComposing=true`）は対象外（`preventDefault` しないので dialog の `cancel` が発火する。§5。S4.3a で Ark の Dialog になってから確かめる）
4. Esc の段: リスト開 → リストだけ閉じる（Ark の層）、リスト閉 → `onCancel`（Combobox の中の window の capture）。ネイティブ dialog の中、ポップオーバーの中、右ペインのインラインで各10回、1回の Esc で1段。0・30・80・160ms 間隔の3回の連打でも段を飛ばさない（各形態10回）。タグのポップオーバーの `onEscapeKeyDown: preventDefault` が無い
5. 外側クリック・入力欄の祖先のスクロール（`useCloseOnAnchorScroll`）・フォーカスが外へ出るときにリストが閉じ、リスト内の操作では閉じない（ポップオーバーの content の中へ出したリストを含む）。一致しない入力は外側クリックと Esc で消えない。リストを開いたまま backdrop を押すとリストだけ閉じ、ダイアログは残る。Esc 後のフォーカスは入力欄で、再オープンしない

追加の確認（報告に書く）: ユーザーが Windows 実機でダイアログ内のコンボボックスの IME（変換中の Esc・Enter）をキー記録アーティファクトで確かめる。統括はそのための手順と URL を渡す。

### S4.3a ダイアログの置き換え（切り替えて壊れない最小）

タイトル案: 全ダイアログを Ark の Dialog へ置き換え、重なりと背後の判定を書き換える

範囲:
- 共通層 `shared/ui/dialog/`: §3 の部品の形。寿命は案B（呼び出し側が条件レンダーを `AnimatePresence` で包み、共通部品が `useIsPresent()` を Root の `open` に、`present` を常に true で渡し、children を `PresenceContext.Provider value={null}` で包み、`PresenceContext` が無いとき開発時にエラー）。z 40、退出中は `inert`、`persistentElements` にトースト本体、`onInteractOutside` で `canBackdropClose` と開いている層の判定、`onEscapeKeyDown` で `isComposingKey`、`initialFocusEl`（指定が無ければ content 自身）、`finalFocusEl` は開いた時点の要素（`fallbackFocus` と閉じる遷移での移動は S4.3b）、確認は `alertdialog`
- 呼び出し: 今の子タスク案の S4.3 と同じ。`createPortal` 2か所の削除。入れ子のダイアログは親の共通部品の children の中に描く（§3）ので、`WorkEditDialog` で `</Modal>` の後ろの兄弟に描いている `UnsavedChangesPrompt` を `Modal` の中へ移す（Ark は body へポータルするので表示の位置は変わらない）
- 判定: `layerDom.ts` に `DIALOG_CONTENT_SELECTOR` と `hasDialogLayer()`。`useGlobalShortcuts`・`useWorkResultsDismiss`・`NowPlayingLayer` をそれに寄せる（§7）
- トースト: `useTopmostOpenModalDialog` の付け替えを消し、常に body へ出す（`popover="manual"` は S4.5 まで残す）。`Toast.tsx` が表示中の本体を返す関数を公開する
- docs: design-system.md の階層表と段落（§2）、Escape・Motion 節

受け入れ条件:

1. `Modal`・`ConfirmDialog`・`Lightbox` と全呼び出しが Ark の Dialog になり、`rg "showModal|<dialog|openModalDialogsAtom|useTopmostOpenModalDialog" client/src` が0件。`useDialogModal.ts`・`focusable.ts` が無い。`RegisterWorkDialog`・`DlsiteEditor` に `createPortal` が無い
2. Esc・×・キャンセルが同じ `onClose` に集まり、保存中・編集中の条件（SmartFolderDialog・RegisterWorkDialog・WorkEditDialog の dirty・SettingsModal のフォルダー編集）が現行どおり。入れ子（作品編集 > 未保存／確認／DLsite、スキャン > 確認、設定 > 確認）で Esc が最前面だけを閉じる。ダイアログの中のメニュー・ポップオーバー・コンボボックスが見えて押せ、Esc で一段ずつ閉じる。ダイアログの中のコンボボックスで変換中の Esc（CDP の `imeSetComposition` 中、`key=Process`・keyCode 229）でダイアログが閉じない。各10回
3. backdrop: 層を開いたまま押すと層だけ閉じてダイアログは残り、2回目で閉じる。ポップオーバーの中のコンボボックスはポップオーバーごと閉じる。確認ダイアログは backdrop で閉じない。保存中（`canBackdropClose` が false）は閉じない。各10回
4. 開閉に出入りのアニメーションが付き、退出中は `inert`。初期フォーカスが現行どおり（確認はキャンセル、作品編集はタイトル、検索の保存は名前、指定の無いダイアログは content 自身）。開いた元が残っていれば、閉じたときそこへ戻る
5. ダイアログ表示中（入れ子、フォーカスが BODY・content、退出中を含む）に、再生の Space・矢印、一覧の Esc の選択解除、再生中の層の Esc が背後へ漏れない。判定は `hasDialogLayer()` の1か所。smoke に退出中の2回目の Esc と BODY の Space を含む
6. ダイアログ表示中でも既存のトーストが最前面に見え、操作ボタンと閉じるが押せてダイアログが閉じない（入れ子の A > B、A > 確認でも）。トーストの左右の高さでも、ダイアログのボタンと backdrop が通常どおり反応する。設定・スキャンを外から閉じたとき（`closeActiveModal`。中で確認を開いた状態を含む）、body の `pointer-events`・外側の `aria-hidden`・スクロールの固定が残らない
7. `pnpm check && pnpm test` と `pnpm test:smoke` が通る。入れ子の子のダイアログで `AnimatePresence` を外すと開発時エラーになる unit が1本ある。ダイアログ前提の unit と smoke のロケータを直し、削除・緩和したテスト期待値とその行き先を報告に書く。階層表と Esc の記述が実装と一致している

追加で確かめること（報告に書く）: §11 の S4.3a の行。

### S4.3b ダイアログの戻し先

タイトル案: ダイアログを閉じたときの戻し先を、開いた元が消えても指定できるようにする

説明: TASK-528（開いた元が消えたときのフォーカス）はここで解消し、満たしたら閉じる。依存: S4.3a。

範囲: 共通部品の `resolveReturnTarget()`（開いた時点の要素 → `fallbackFocus` → null）を `finalFocusEl` に渡し、`open` が false になる遷移で同じ先へ同期で移す（§4）。§4 の表のダイアログに `fallbackFocus` を宣言する。backdrop で層だけ閉じたあとのフォーカス（§4）。実現方法（層の閉じる遷移での明示的な移動か、Ark の既定の復帰か）は、実装で層ごとに測って選び、報告に書く。

受け入れ条件:

1. 閉じたときは、開いた時点の要素（メニューの中ならトリガー）へ、それが消えていれば `fallbackFocus` へ戻る。Esc・閉じるボタン・確定で BODY を経由しない（backdrop の一瞬の BODY はブラウザの既定動作として除く）。メニュー項目から開いた各ダイアログと、開いた元を消した場合で各10回
2. `fallbackFocus` を宣言したダイアログの一覧と、宣言しなかったものの理由が報告にある（§4 の表を確かめた結果）
3. メニュー項目から開いて 0ms で Esc しても BODY に止まらない（作品編集・確認で各10回）。通常の閉じで focusin が増えない
4. 入れ子を閉じたとき、下のダイアログの初期フォーカスの先への経由で状態が変わらない
5. ダイアログの中で層を開いたまま backdrop を押して層だけ閉じたとき、フォーカスはダイアログの中に残り（コンボボックスは入力欄、メニューはトリガー、ポップオーバーは開く前の要素）、BODY に残らない。各10回
6. TASK-528 の AC#1〜#3 を満たす。検索の保存の「複製」の約67ms の BODY 経由（今の子タスク案の「追加で測ること」）を測り直し、残るなら原因と、起票するか対応なしかの根拠を報告する
7. `pnpm check && pnpm test` と `pnpm test:smoke` が通る。ADR-0043 のフォーカスの節が実装と一致している

### S4.4 段階2の例外の削除

範囲の差し替え: 今の子タスク案の範囲から「`OPEN_LAYER_SELECTOR` のうち dialog 専用の部分」を外す（`OPEN_LAYER_SELECTOR` は Ark Dialog の `onInteractOutside` が使い続ける）。`layerContainer` はポップオーバーの content への分岐だけが残る。依存は S4.3b。

（受け入れ条件は変えない）

### S4.5 トースト

説明の差し替え: ダイアログの上で押せる手当ては S4.3a で入れた `persistentElements`（トースト本体）。ここでは top layer（`popover="manual"`・`showPopover`）をやめて z 60 の fixed の host にする。Ark の Toast には今は載せず（§6）、ADR-0043 に今は載せない理由と見直しの余地を書く。依存は S4.3a（S4.3b と並行できる）。

受け入れ条件の差し替え:

1. `popover` 属性と `showPopover`・`hidePopover` の呼び出しが無く、host は z 60 の fixed。`rg "<Toast\b" client/src` が `GlobalToast.tsx` だけを指す
2. ダイアログ表示中に、トーストが最前面で、操作ボタンと閉じるが押せる。トーストの左右の高さでダイアログのボタンと backdrop が通常どおり反応する（実ブラウザで確認）
3. トーストの位置はダイアログの有無で変わらず、再生バーが出ていれば（`aboveDock`）その高さ＋12px、無ければ下から20px。出入りの動き（reduced-motion でも opacity を止めない）が現行どおり

## 10. ADR の書き換え

各子タスクで、変えた範囲を書き換える。

ADR-0043:

- 土台: トーストは今は載せ替えない。理由と見直しの余地（§6）
- 薄い共通層: 置き場所に `dialog/` を足す
- motion との組み方: 「Root に `present={open || !exitDone}` を渡し…」の箇条を、部品を常に描く層（メニュー・ポップオーバー・コンボボックス）の方式として残し、ダイアログは「呼び出し側の条件レンダーを `AnimatePresence` で包み、共通部品が `useIsPresent()` を Root の `open` に渡す。`present` は常に true。children は `PresenceContext` を切る」と書く。分ける理由（トリガーの有無と、閉じている間マウントしないこと）を1文で添える。「表示する対象は、退出中も変わらないように props で渡すか…」はメニュー・ポップオーバーの話として残す。「退出中も `data-state` が `open` のまま」はダイアログでも同じ（実測）なので変えない
- Esc: コンボボックスのリスト閉の Esc は Combobox の中の window の capture で `onCancel` を呼ぶこと。IME のガードの置き場所と対象（自分の入力欄からの変換中のキーすべて）
- フォーカス: ダイアログの戻し先の解決（開いた時点の要素 → ダイアログごとの代わり）と、閉じる遷移で同じ先へ移すこと（トラップの開始が `raf` の中なので、開いた直後に閉じると Ark が復帰しないため）
- ダイアログ: 「置き換えの設計で決める」とした箇所を現在形に。退出アニメーションの組み方（上の motion との組み方を参照）、`alertdialog` は backdrop で閉じない、層を開いたままの backdrop は層だけ閉じる（全層共通）、modal は body の `pointer-events` を止める、トーストは本体を `persistentElements` に渡す（host は渡さない理由）、階層の値はアプリ側（design-system.md）
- 帰結:
  - 「ポップオーバーは軽い層なので…ネイティブ dialog の backdrop は…」の行を Ark の Dialog の言い方に
  - 「Ark UI の Dialog では、body にフォーカスがあると再生中の Space が背後に漏れた」を「層以外でキーを受ける処理は `hasDialogLayer()`（開いている・退出中を問わずダイアログの content があるか）で止める。退出中の2回目の Esc も背後へ渡さない」に
  - 「フォーカスできない領域のクリックでは…約10ms だけフォーカスを body へ移してから…」の例外に、ダイアログの backdrop（約14〜39ms）を含める
  - 依存点に足す: `persistentElements` の要素に Ark が `pointer-events: auto` を付けること、層だけ閉じる判定がダイアログの外側の判定が層より先に走る順序に頼ること、modal の間に開いている層は最前面のダイアログのものだけという前提（ポップオーバーからダイアログを開かない）、zag の combobox の入力欄が Esc を `preventDefault` すること、zag の focus-trap が `raf` で開始すること
  - IME の帰結に、コンボボックスの `keyCode=229`・`isComposing=false` の Esc の件を足す

ADR-0014:

- 原則3 の「フォーカス復帰には使わない（軸A→B切替時に旧Aが新Bからフォーカスを奪うため）」に、例外として「Ark UI の Dialog の `open` に渡す」を足す。原則3 が禁じたのは、退出の完了など遅い時点の復帰が、その間に開いた別の層のフォーカスを奪う失敗だった。案B では `useIsPresent()` が false になるのは退出の開始で、復帰の先はアプリの `resolveReturnTarget()` が決め、フォーカスがすでに外の操作できる要素へ移っていれば動かさない。そのため禁じた失敗は起きない。用途 (c)（再オープン時の初期フォーカス）の訂正と同じ形で、用途 (d) として書く

## 11. 未確認の点と確かめる子タスク

| 未確認 | どこで確かめるか |
|---|---|
| Windows 実機の IME（ダイアログ内のコンボボックスの変換中のキー） | S4.2 の後にユーザーが実機で |
| window capture の構成での IME（計測は親配線＋`ignoreComposingKey`） | S4.2 の AC3 |
| Ark の Dialog の中のコンボボックスで変換中の Esc（ネイティブ dialog の間は対象外） | S4.3a の AC2 |
| Esc の連打: Ark Dialog 内のポップオーバーの 80・160ms、ネイティブ dialog | S4.2 の AC4 |
| ポップオーバーの content の中へ出したリスト（計測は body） | S4.2 の AC5 |
| 実際の `TagAddPopover` の組み合わせ（計測はハーネスのポップオーバー） | S4.2 の AC4・AC5 |
| ダイアログ内でリストを開いたままの Tab（ポップオーバー・ダイアログの形は記録に失敗した） | S4.2 |
| 候補9件以上（上限8）の表示、候補が長いときの省略、狭い幅 | S4.2 |
| ネイティブ dialog の中で、リストを開いたまま backdrop を押したときのガードの効き | S4.2 の AC5 |
| 決定の z の値（40／50／60）そのもの（計測は 60／65／top layer） | S4.3a の AC2・AC6 |
| トースト本体を `persistentElements` に渡す構成（計測は host） | S4.3a の AC6 |
| 開いている層の判定を `:not([inert])` で引く形（計測は `[data-state=open]`） | S4.3a の AC3 |
| 寿命（案B）の遅延読み込み（`Suspense`）での開閉と退出、Esc 以外の閉じ方での戻し先、reduced-motion での退出、実クリックでの開き直し | S4.3a |
| 外側の `AnimatePresence` を忘れたときにフォーカスが戻らないこと（推測） | 確かめない。開発時のエラーで防ぐ |
| 外から閉じる経路（`closeActiveModal`）の後始末 | S4.3a の AC6 |
| ダイアログの出入りの最中に層を開いたときの配置 | S4.3a |
| 入れ子の暗さが今のネイティブ dialog と同じか、出入りの見た目 | S4.3a の確認でユーザーに見せる |
| 孫の入れ子（確認の上の確認がある箇所）と Lightbox の戻し先 | S4.3b |
| 閉じる遷移での移動（未試作） | S4.3b の AC3 |
| backdrop で層だけ閉じたときの戻り先（メニュー・ポップオーバー・コンボボックス） | S4.3b の AC5 |
| `fallbackFocus` を宣言するダイアログの一覧（コード読みの候補） | S4.3b の AC2 |
| z 60 の host（top layer なし）で押せること | S4.5 の AC2 |
| Windows 実機のスクロールバー幅での `preventScroll` | 確かめない。本番はドキュメントがスクロールしない |
