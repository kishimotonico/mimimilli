---
id: doc-14
title: TASK-539 トースト見直しの調査（現行規則・呼び出し元・Ark Toast）
type: other
created_date: '2026-12-03 01:52'
updated_date: '2026-12-03 01:52'
---
# DRAFT-89 トースト現状調査

調査日 2026-12-03。リポジトリは master（読み取りのみ）。Ark UI は `@ark-ui/react` 5.40.1、解決される `@zag-js/toast` と `@zag-js/dialog` は 1.49.0（`node_modules/.pnpm` には 1.47.0 も残っているが、client が使うのは 1.49.0。toast の store・utils・machine は 1.47.0 と 1.49.0 で挙動差なしを diff で確認）。「事実」はコード・文書の確認済みの内容、「推測」は試作していない見立て。

## 1. 現行の規則と実装

事実。

- 構成: 発行元は `useToast()`（`client/src/shared/ui/useToast.ts`）で要求を `toastRequestsAtom`（`shared/model/toastRequestsAtom.ts`、`Map<useIdのid, ToastRequest>`）へ書く。読み手は `GlobalToast`（`app/ui/GlobalToast.tsx`）だけで、1件を選んで `Toast`（`shared/ui/Toast.tsx`）へ渡す
- 要求の形: `{ message, variant(info|success|warning|error), actionLabel?, onAction?, onDismiss?, priority(action|notice), requestKey?, dismissOnUnmount? }`
- 1つの `useToast` インスタンスは同時に1要求しか持てない（id が固定で、`show` は同じ id を上書き）。同じ発行元が続けて出すと前の要求は置き換わる。`ScanRuntime` が `terminalToast`・`errorToast`・`failureToast` の3つを持つのは `dismiss()` が発行元単位のため
- 優先順位（`pickToastRequest`）: variant が error の要求が最優先（発行元の priority は無視）、次に priority が action、次に notice。同順位内は Map の走査順で最後のものが勝つ。なお JS の Map は既存キーへの `set` で順序が動かないので、「後に出した方が勝つ」ではなく「発行元 id が先に作られた順」の最後になる（推測を含まない JS の仕様だが、挙動の試験はしていない）
- 破棄: 選ばれなかった要求は `GlobalToast` の `useLayoutEffect` で毎回 atom から取り除かれ、`onDismiss` が呼ばれる。キューは持たず、上位が消えても再表示されない（design-system.md が「待機にすると、上位が消えたとき文脈を失った古いトーストが不意に出る」ので採らないと明記）
- 寿命: action 無しは5秒（`TOAST_AUTO_DISMISS_MS`）、action 付きは10秒（`TOAST_ACTION_AUTO_DISMISS_MS`）。error は自動消滅せず × での手動クローズのみ。種別（success・warning）では寿命は変わらない
- 一時停止: `Toast.tsx` の `useAutoDismissTimer` が hover とフォーカスを独立に管理し、両方外れたら残り時間から再開。要求ごとに `requestKey`（useToast の id＋発行カウンタ）が変わるとタイマーを取り直す。`onDismiss` は ref で最新を持つ
- 表示位置: body へポータルした z-index 60 の fixed の host（`pointer-events-none`、トースト本体だけ `pointer-events-auto`）。位置はダイアログの有無で変わらない。再生バーが出ていて再生中の層が開いていなければ `--dock-height`＋12px、無ければ下から20px。top layer（popover）は使わない
- ダイアログとの関係: `DialogLayer.tsx` の `onInteractOutside` が `getToastElement()`（`Toast.tsx` のモジュール変数で、今表示中の本体）を見て、target がトーストの中なら `preventDefault` する。modal の間に Ark が body の `pointer-events` を止めるが、トースト本体の `pointer-events-auto` で押せる。キーボード（Tab）では届かない（design-system.md に明記された制限）
- 出入り: motion の `AnimatePresence` と `fadeSlideUp`。退出中は `inert`。reduced-motion では opacity も含めて duration 0（アプリ共通の `useMotionVariants.timing()`）
- `dismissOnUnmount`: 既定 true で、発行元のアンマウント時に自分の要求を取り下げる。false を渡すと画面遷移・ダイアログ閉鎖をまたいで残る。onAction は自動では閉じず、閉じたい発行元が `toast.dismiss()` を明示的に呼ぶ
- `onDismiss` の意味: ホストが要求を手放すとき（手動 close・自動消滅・即時破棄のいずれでも）に1回呼ぶ。発行元の状態（エラー文字列、undo 可能なタグなど）を片付けるために使う。アンマウントの取り下げでは呼ばれない（`useToast` の unmount は atom から消すだけ）
- `useToast().error(message)` は `variant: "error", priority: "notice"` のショートカット
- 有効な型の priority は `"action" | "notice"` のみ（`background` は TASK-447.25 で削除済み）

## 2. 呼び出し元の一覧

事実（ファイル:行は `client/src/` 以下、master 時点）。priority 列の「-」は `toast.error()` で priority が選択に関与しないもの。「辿れる」は、負けて破棄されたとき別の場所から同じ操作・情報に届くかの判定。

### 取り消し（元に戻す）を持つもの

| 場所 | variant / priority | dismissOnUnmount | 負けたとき別の場所から辿れるか |
|---|---|---|---|
| `features/library/model/useSmartFolderEditor.ts:143`（自作スマートフォルダー削除の「元に戻す」） | success / action | false | 辿れない。削除は確認なしで行われ（design-system.md 228行）、復元口はこのトーストだけ。サーバー側に削除履歴の画面は無い。今回の障害の原因 |
| `features/library/model/useSaveSearch.ts:55`（検索の保存の上書きの「元に戻す」） | success / action | false | 辿れない。上書き前の条件・既定ソートを戻せるのはこのトーストだけ。手で条件を作り直せば同等にはできる（再実行は手作業） |
| `features/scan/model/useCandidateExclusions.ts:66`（候補の除外の「元に戻す」） | success / action | false | 辿れる。スキャンの未登録タブの「除外済み」一覧（`ExcludedList.tsx`、`restoreFromList`）から戻せる。design-system.md の例にも書かれている |
| `features/library/ui/preview/WorkEditTagsField.tsx:51`（作品編集ダイアログのタグ削除の「元に戻す」） | success / action | 既定の true | 辿れない。ただしダイアログの下書きなので、保存前なら再入力かダイアログのキャンセルで戻せる（保存はダイアログ側の一括 draft）。`onDismiss` で undo 可能タグの状態を消す。ダイアログを閉じるとアンマウントで取り下げ |
| `features/library/ui/preview/WorkTagEditor.tsx:147`（作品詳細のタグ削除の「元に戻す」。削除は即保存） | success / action | 既定の true | 辿れない。タグを再入力すれば戻せる（再実行は1操作）。エラー表示（同:140）は variant error なので勝つ側 |
| `features/player/model/usePlayer.ts:136`（トラックスキップの「このトラックを再試行」） | warning / notice | 既定の true | 辿れる。トラックリストから同じトラックを選び直せる。元に戻す系ではなく再試行 |
| `features/scan/ui/ScanRuntime.tsx:29, 41, 81`（スキャンの中止・失敗・完了の「開く」） | info・error・success / notice | 既定の true | 辿れる。サイドバーの状態欄・スキャンモーダルから見られる（doc-13・TASK-513.2 の方針） |
| `features/scan/ui/ScanRuntime.tsx:111`（スキャンの開始・中止の失敗） | error / notice（`onDismiss` で `clearError`） | 既定の true | 辿れる（`scanJob` の `state.error` が残る） |

### 取り消しを持たないもの

| 場所 | variant / priority | dismissOnUnmount | 負けたとき辿れるか・メモ |
|---|---|---|---|
| `features/scan/model/useCandidateExclusions.ts:49`（除外失敗の「元に戻せませんでした」） | error / notice | false | error なので勝つ側 |
| `features/scan/model/useCandidateExclusions.ts:92`（一覧から戻した完了通知） | success / action | false | 完了の報告のみ。失っても結果は一覧で見える |
| `features/library/model/useSmartFolderEditor.ts:122`（スマートフォルダー操作の失敗） | error（`toast.error`） | 既定の true | 勝つ側 |
| `features/scan/ui/ScanModal.tsx:91, 102`（候補の追加結果） | warning・success / notice | 既定の true | 結果は未登録タブと新規作品で見える |
| `features/scan/ui/scanModal/NeedsAttentionActions.tsx:24`（`useOutcomeToast`。取り込み・読み直し・登録解除の結果） | success・warning / action | false | 完了報告。結果は一覧に反映 |
| 同:41, 79, 101 | error | 既定の true | 勝つ側 |
| `features/files/ui/FilePreviewWorkActions.tsx:126, 217`（取り込み・登録のカバー警告） | warning / action | false | 警告の報告。作品側で再設定できる |
| 同:100, 115, 141, 150 | error | 既定の true | 勝つ側 |
| `features/library/ui/preview/WorkDetail.tsx:119`（登録解除の成功） | success / notice | false | 完了報告 |
| 同:115 | error | 既定の true | 勝つ側 |
| `features/library/ui/preview/DlsiteEditor.tsx:295, 326`（差分なし・適用結果） | info・success・warning / notice | 既定の true | ダイアログ内。結果は画面に反映 |
| `features/settings/ui/TagPrefixSettings.tsx:63, 103`（prefix の追加・削除の完了） | info / action | 既定の true | 完了報告。設定モーダル内 |
| `features/dlsite/ui/DlsiteJobRuntime.tsx:45`（DLsite取得ジョブの失敗） | error / notice（`onDismiss` で `clearError`） | 既定の true | 勝つ側。`state.error` が残る |
| `features/files/ui/FilesAddressBarMenu.tsx:30`（パスのコピー成功） | success / notice | 既定の true | 完了報告 |
| 同:32 | error | 既定の true | 勝つ側 |
| `entities/player/model/usePlayWork.ts:26` | error | 既定の true | 勝つ側 |
| `entities/work/ui/SourceProjectionNotice.tsx:29` | error | 既定の true | 勝つ側 |
| `features/library/ui/HasErrorBulkUnregisterBanner.tsx:22` | error | 既定の true | 勝つ側 |
| `features/library/useDownloadLibraryExport.ts:11, 15` | error | 既定の true | 勝つ側 |

要点（事実）。

- 取り消しの口が「トーストだけ」のもの（元に戻す操作を再実行できないもの）は、自作スマートフォルダーの削除と、検索の保存の上書きの2つ。`useSmartFolderEditor` の削除は確認ダイアログを経ない設計（design-system.md 228行）
- 負ける相手は error だけでなく、同じ action 同士でも起きる。同じ priority 内は Map の走査順で最後のものが勝つので、別の発行元の action が直後に出れば前の action の「元に戻す」は消える（ScanModal の追加結果は notice なので action に負ける）
- error variant は手動クローズのみなので、error を出したまま閉じ忘れると、以後すべての action・notice は表示されずに即時破棄され続ける。今回の障害はこの構造から出る
- ダイアログ内（作品編集ダイアログ、設定モーダル、スキャンモーダルなど）から出る要求は、Tab で届かない場所に出る

## 3. 経緯と却下済みの案

事実。

### 文書の記述

- design-system.md の「Toast は単一ホスト（GlobalToast）に集約する」（119〜158行）: 単一ホストにしたのは、2つのインスタンスが同じ固定位置に出て片方がボタンを覆うのを避けるため。キューにしない理由は「表示される前の待ち時間に寿命が無く、上位が消えたときに文脈を失った古い状態のトーストが不意に出る」から。破棄した内容は要求元が別の場所から辿れることを保証する（例: 候補除外の Undo は未登録タブの除外済み一覧から戻せる）。辿れない一度きりの操作（例: タグ削除の Undo）は、「負ける相手が手動クローズのみの error に限られ、再実行が1操作で済む」と判断できる場合に限り許容する。今回のスマートフォルダー削除の取り消しは、再実行が1操作で済まないので、この許容条件の外にある
- 同「Toast の表示寿命・種別・見た目」: 寿命は種別でなく action の有無で決まる（5秒・10秒）、hover・focus で停止、error は手動のみ
- ADR-0043（`docs/adr/0043-ui-primitives-ark-ui.md` 30行）: トーストは Ark UI の Toast に載せず自作の単一ホストを残す。理由は、優先順位と破棄の規則（単一スロット、error > action > notice、選ばれなかった要求は即時破棄して `onDismiss`）が toaster のキューの考え方と合わず、載せても選別を前段に残して常に1件だけ流す形になるため。Ark に任せられる寿命タイマーと hover・focus の一時停止は今の `useAutoDismissTimer` とテストが持っている。出入りは motion の `fadeSlideUp` で組んでいて Ark の Toast の presence と時計が二重になる。「ライブラリを活かしてより簡素にできる形が見えたら見直す（DRAFT-89）」。98・103・110・139行はダイアログとの関係（`onInteractOutside` で本体の中の操作を外側として扱わない、`persistentElements` は未処理 rejection のため不使用、top layer は使わない）
- doc-13（`backlog/docs/doc-13 - TASK-531.1-…設計（合意済み）.md`）§6 と §1「トースト（AC2）」: ダイアログの上で押せるかを実ブラウザで計測し（何もしない: 押せるがダイアログが閉じる 10/10、`persistentElements` に host: 閉じない 0/10 だが帯の範囲のクリックを奪う、ダイアログ content 内ポータル: 入れ子で隠れる、`modal={false}`: トラップと backdrop の閉じを失う）、最終的に本体の `pointer-events-auto` と `onInteractOutside` の組み合わせを採用。Ark の Toast は試作していない。載せない理由3点（優先順位と破棄の規則が toaster の考え方と合わない、寿命タイマーと一時停止は既に自作が持つ、motion の退出と Ark の presence の二重の時計は配線が要る（推測）、ダイアログ上で押せるかは Ark の Toast でも同じ問題で `persistentElements` が要る（推測））。キーボードで届かない制限と `aria-hidden` で読み上げられない制限は「受け入れる」と決定（スクリーンリーダーは使わない前提）
- TASK-531.6（Done）: top layer をやめて z 60 の fixed の host にし、規則は変えずに残した。ユーザー承認の逸脱として ADR-0043 に理由と見直しの余地を書いた

### 過去のトースト関連タスク（Done）

- TASK-428.2: 寿命（5秒・10秒）、hover・focus で一時停止、error は手動クローズ、dialog 内通知は dialog 内に出す契約を定義（その後 TASK-531.6 で位置の規則は変わった）
- TASK-447.15: 個別 atom 13個の if 連鎖を `toastRequestsAtom`＋`useToast` の要求集合に一本化。優先度を error > action > notice > background の4段にし、「variant=error の要求が action 扱いで別の action に負けて未表示のまま消える」不具合を直した。`useTopmostOpenModalDialog` の MutationObserver を廃止
- TASK-447.25: 使われていない `background` を削除（error > action > notice の3段）
- TASK-447.20: スキャン結果トーストの橋渡しの atom を無くし ScanRuntime から直接 `useToast` を呼ぶ形に
- TASK-513.2: スキャンの終端を種別ごとに出し分け、サイドバー状態欄とトーストを直した
- ADR-0014: Toast を単一スロットにし、`AnimatePresence` の子に key を付けない（連続する Toast が同一キーを共有して退出を取り消す挙動を前提にしている）。表示世代トークンの照合は不要と撤回
- ADR-0015・`docs/client-error-handling.md`: ジョブの失敗は store の `state.error` に持ち、Runtime が `useToast` へ変換する。表示経路は atom → toast に一本化

### 検討して退けた案（記録があるもの）

- キュー型（待機して後から出す）: design-system.md の理由は上記。寿命が待ち時間に無く、文脈を失った古いトーストが出る
- 複数同時表示: 記録は見つからなかった。単一ホストの理由は「同じ固定位置に2つ出て重なる」衝突の回避。複数同時表示を明示的に検討して退けた記述は無い（ADR・doc-13・タスクのいずれにも見当たらなかった）
- ダイアログ内ポータル（z 70・popover なし）、`persistentElements` に host を渡す、`modal={false}`: doc-13 §1 で計測し退けた（理由は上記）
- Ark の Toast への載せ替え: doc-13 §6・ADR-0043 で「今は載せない」と決定。試作はしていない

## 4. 関連テスト

事実（`client/tests/` 以下）。

### 規則そのものを縛るもの

- `unit/globalErrorToast.test.tsx`（`describe("GlobalToast")`）: 要求が無ければ何も表示しない／優先度の異なる要求から priority の高い方を選ぶ（action > notice）／variant=error は発行元の priority に関わらず最優先／選ばれなかった要求は即座に破棄され `onDismiss` が同期的に呼ばれる／上位の要求が消えても破棄済みの要求は改めて表示されない／`onAction` は選ばれた要求のものだけ
- `unit/Toast.test.tsx`: z-60 の fixed の host に出し popover 属性を持たない／非表示時は退出アニメ完了まで文言が残る／退出中のボタンは inert／退出中に新しいトーストが割り込んでも新しい方が残る／action 無し5秒・action 付き10秒で自動的に閉じる／error は自動で閉じない／hover 中は消去を止め離れると残り時間から再開／同じ文面でも `requestKey` が変われば寿命タイマーを取り直す／hover とフォーカスは独立に管理
- `unit/useToast.test.tsx`: 既定ではアンマウントで要求が取り下げられる／`dismissOnUnmount: false` ならアンマウントしても残る

### 発行元の個別テスト（`toastRequestsAtom` の中身か画面のトーストを直接見るもの。載せ替え時の影響範囲）

- `unit/useSmartFolderEditor.test.tsx`: 削除で「元に戻す」を出す（573行付近）、元に戻すは削除した行を同じ定義で復元（626）、元に戻せなかったとき（646）、404・409 の失敗（93・339・399・447・558・609）。`toastRequestsAtom` を直接読む（13・50行）
- `unit/useWorkTagEditor.test.ts`（削除に成功すると undo トーストが出て undo で戻す 63、失敗時は undo が出ない 175、保存中の undo 要求を無視してトーストを残す 222）、`unit/WorkTagEditor.test.tsx:65`（保存失敗は error variant・手動クローズ）、`unit/WorkEditDialog.test.tsx`
- `unit/ScanRuntime.test.tsx`（開始失敗で error トースト、閉じると消える 94／失敗→再試行→成功で古いエラーが残らない 116／中止 API 失敗後の完了 152／閉じている間の中止・失敗 252・270／モーダルが開いている間は出さない 301／新しいスキャンで前の終端のトーストは消える 425／409 でトースト要求が積まれない 503）、`unit/runtimeEventSource.test.tsx:260, 283, 306`
- `unit/UnregisteredTab.test.tsx:765, 782, 922`（除外のトースト、最後の候補を除外してタブが外れても「元に戻す」は動く）、`unit/scanModal.test.ts:1242, 1292, 1350, 1521`、`unit/needsAttentionTab.test.tsx:241, 270, 323, 374`
- `unit/WorkDetail.test.tsx:233, 255`（解除成功の success トースト、アンマウント済みでも届く）、`unit/DlsiteEditor.test.tsx:84, 104, 257`、`unit/DlsiteJobRuntime.test.tsx:125`、`unit/usePlayer.test.ts:728`（トラックスキップ→再試行で閉じる）、`unit/FilePreviewRegisterCover.test.tsx:86, 96`、`unit/librarySortMenu.test.tsx:311`

### smoke

- `smoke/sidebarEdit.smoke.spec.ts:55`: 削除してトーストの「元に戻す」で同じ位置・同じ URL のまま戻る
- `smoke/saveSearch.smoke.spec.ts:84`: 上書きしトーストの「元に戻す」で条件が戻る
- `smoke/unregisteredDlsite.smoke.spec.ts:148`: 除外でき、「元に戻す」で戻るとトーストも消える
- `smoke/library.smoke.spec.ts:602, 702-704`: 「候補を除外しました」トーストと「元に戻す」（`page.locator("output")` でトーストを探している。Ark の Toast に載せるとロケータの前提が変わる可能性）
- 現状、error が出ている間に action が負けることを縛るテストは `globalErrorToast.test.tsx` の単体のみ。実際の発行元（スマートフォルダー削除）と error が重なる結合は縛られていない

## 5. Ark UI Toast の能力

事実は `node_modules` のソースと型で確認（ctx7 の `/websites/ark-ui` の記述とも一致）。

### API の形

- `createToaster({ placement, max, overlap, gap, offsets, duration, removeDelay, pauseOnPageIdle, hotkey })` で store（`toaster`）を作り、`<Toaster toaster={toaster}>{(toast) => <Toast.Root>…}</Toaster>` を `Portal` の中に置く。`Toaster` は `role="region"` かつ `aria-live="polite"` の group で、toast ごとに別の machine（`ToastActor`）が走る
- 主な store メソッド: `create`・`update`・`remove`・`dismiss`・`pause`・`resume`・`isVisible`・`isDismissed`・`getVisibleToasts`・`getCount`・`promise`、型別の `success`・`error`・`info`・`warning`・`loading`
- toast の Options: `title`・`description`・`duration`・`removeDelay`・`id`・`type`・`priority(1〜8)`・`onStatusChange`・`action`（`{ label, onClick }`）・`closable`・`meta`

### 同時表示数・キュー・優先度

- `max`（既定24）で同時表示数を決める。超えた分は `toastQueue` に積まれ、**破棄ではなく待機**になる。表示中の toast が消えたとき `processQueue` が `priority` の小さい順に取り出す
- `priority`（1が最高、8が最低）は**待機中のキューの並びにだけ**効く。表示中の toast を押しのける（preempt する）機能は無い。既定値は type と action の有無で決まり、error＋action=1、error=2、warning＋action=3、loading＋action=4、loading=5、warning=6、success＋action=5、success=7、info＋action=6、info=8
- 同じ `id` で `create`/`update` すると、表示中ならその場で内容が置き換わり、待機中ならキュー内で置き換わる（`toasts` と `toastQueue` の両方を検索）。単一スロットを `id` 固定で作ることはできる（その場合は「後から来た方が勝つ」で、error を守る機能は無い）
- したがって、`max: 1` にした場合、手動クローズの error が出ている間に出した action トーストは**破棄されず待機する**。error を閉じた時点で初めて表示され、そのとき寿命が始まる。現行の「即時破棄・待機させない」とは逆の挙動。doc-13・design-system.md が退けた「文脈を失った古いトーストが不意に出る」問題がそのまま起きる（推測ではなく store のコードからの帰結）
- 現行の規則を保つなら、`max: 1` の toaster の前段に `pickToastRequest` のような選別を残し、選ばれなかった要求を発行側で破棄する形になる（ADR-0043 が書いたとおり）。ライブラリに任せられるのは表示・タイマー・一時停止・フォーカス・アニメーションの部分

### 寿命・一時停止

- 既定の寿命は type で決まる: info 5秒、error 5秒、success 2秒、warning 5秒、loading は無期限、DEFAULT 5秒。`duration` を渡すと上書き。`duration: Infinity` または `type: "loading"` で自動消滅しない（`visible:persist`）。現行の「action 付き10秒、無しは5秒、error は手動」は `duration` を発行側が計算して渡せば再現できる
- 一時停止: group が pointer の enter/leave と focus within を見て `store.pause()`/`resume()` を呼ぶ（全 toast が対象）。タブが非表示のとき自動で一時停止（`pauseOnPageIdle` 既定 true。ADR/ドキュメントの表は false と書いてあるが、1.49.0 のソースの既定は true。ctx7 の表記と食い違う）。残り時間から再開する（`remainingTime`）。現行の hover・focus 独立管理と同等の保証を持つかは、1.49.0 の `refs.isPointerWithin`・`isFocusWithin` から両方外れて初めて再開する形（resumeToasts）に見える

### 手動クローズ・アクション

- `closable`＋`Toast.CloseTrigger`、`Toast.ActionTrigger`（`action: { label, onClick }`）。**アクションのクリックは `onClick` のあと自動で toast を閉じる**（`send({ type: "DISMISS", src: "user" })`。`event.defaultPrevented` なら閉じない）。現行の「onAction は閉じない」とは逆で、発行元が `preventDefault` するか、失敗時に残したい要求だけ個別に扱う必要がある
- `onStatusChange({ status: "visible" | "dismissing" | "unmounted", src })` が現行の `onDismiss` に対応する。`src` が "user" なら手動操作。自動消滅・`dismiss` 呼び出し・手動クローズが区別できるかは未確認（`src` の値の網羅は見ていない）。アンマウントでの取り下げ（`dismissOnUnmount`）に相当する機能は無い

### 表示と退出

- 位置は group の fixed スタイルで決まる（`placement` と `offsets`、z-index は `MAX_Z_INDEX`）。現行の「再生バーの上は `--dock-height`＋12px、無ければ20px」は `offsets` を動的に変えるか CSS で上書きする必要がある（`aboveDock` の判定は現行のままホスト側）
- 退出は `removeDelay`（既定200ms）と `data-state` の CSS トランジション。motion の `AnimatePresence` とは別の時計になる（doc-13 の推測は妥当）。group の `pointer-events` は toast があれば auto、無ければ none

### ダイアログ（Ark Dialog）との関係

- Toaster の group は `trackDismissableBranch` で `@zag-js/dismissable` の layer stack に「branch」として登録される（toast が1件以上あるとき。ソースの `setDismissableBranch`）。dialog の外側判定（`dismissable-layer.mjs` の `isInBranch(target)`）は branch の中の操作を外側として扱わず、dialog を閉じない。toast と dialog は client の依存で同じ `@zag-js/dismissable` 1.49.0 を共有するので、同じ layer stack を見る。現行の自作では `DialogLayer.tsx` の `onInteractOutside` で手当てしているが、載せ替えれば不要になる可能性が高い（推測。Ark の Toast は試作していないので、実ブラウザで dialog の上のクリック・フォーカスの確認が要る）
- modal の間に body が `pointer-events: none` になっても、group のインラインの `pointer-events` が toast があれば auto なので押せるはず（推測）
- フォーカス: ホットキー Alt+T（`hotkey`、既定 `["altKey","KeyT"]`）で group へフォーカスが移り、その中は Tab で操作できる（`focusRegionEl`、`lastFocusedEl` に戻る）。modal の dialog の focus trap との相互作用は未確認（推測: trap が外のフォーカスを奪い返す可能性があり、実機確認が要る）。現行の「ダイアログの表示中に Tab でトーストに届かない」の制限が、ホットキーで改善できる余地はある（この点は推測）
- 読み上げ: group が `aria-live="polite"` の region。modal の間に Ark がトーストを `aria-hidden` にするかは dialog 側の `ariaHidden` が body 外の要素に付ける挙動に依存する。`persistentElements` を渡す代わりに branch の仕組みで除外されるかは未確認（推測）

### 載せ替えで得られるものと残るもの（事実と推測の混在、判断材料）

- 得られる可能性が高い: `useAutoDismissTimer`・hover/focus 一時停止の自前実装の削除、`getToastElement` と `DialogLayer` の `onInteractOutside` の手当ての削除（branch で足りれば）、Alt+T によるキーボード到達、`aria-live` の region、スタック・オーバーラップの表示（使うなら）
- 残る・新たに要る: 優先順位の選別（error 最優先と即時破棄）を保つなら前段の選別が残る。保たず Ark の queue に任せるなら、error が出ている間の action の待機（寿命が始まらず後から不意に出る）をどう扱うかを決める必要がある。`onAction` が自動で閉じる挙動への対応、`onDismiss` の意味（`onStatusChange`）の対応、`dismissOnUnmount` 相当の自前処理、`aboveDock` の位置の制御、motion の退出との二重の時計の整理
- 今回の障害（error の手動クローズ中に「元に戻す」が失われる）は、載せ替えだけでは直らない。Ark の queue（待機）にすると取り消しは失われず error を閉じたあとに出るが、そのとき既に操作から時間が経っていて文脈を失うため、取り消す意味が薄い（推測）。「複数同時表示（`max` を2以上）」にして error と action を並べる案なら、取り消しの手段は保たれる（推測。この構成は design-system.md・ADR で検討した記録が無い）
