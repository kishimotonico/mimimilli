# ADR-0028: 作品を変更する操作とキャッシュ更新方針を entities/work/model に集約する

- ステータス: 承認
- 日付: 2026-09-25
- 関連: [ADR-0025](0025-source-mutation-projection-read-separation.md)（正本変更と投影の分離）、[ADR-0008](0008-persistence-topology-query-ownership-playback-ids.md)、[ADR-0027](0027-dlsite-meta-state-type-separation.md)、[ADR-0030](0030-job-progress-sse-current-state.md)（DLsite 一括取得完了時のキャッシュ更新を置き換え）、[ADR-0033](0033-dlsite-fetch-before-register.md)（DLsite 一括取得完了の更新を置き換え、未設定項目の一括適用と通知を廃止）、backlog TASK-465

## 文脈

作品を変更する操作の入口が Library・Files・Scan・DLsite・App に分かれ、成功後にどのキャッシュを更新するかをそれぞれが決めている。入口は 13 箇所あり、更新する集合は操作の意味ではなく、書いた画面の都合で決まっていた。

- Library の単体登録解除は `["works"]` だけを無効化する。facet・タグ一覧・スマートフォルダーの作品一覧・DLsite 通知は古いまま残る。
- Scan のインラインタイトル編集は、詳細と自分が表示している一覧だけを無効化する。検索やスマートフォルダーの所属、facet は更新しない。
- 作品編集ダイアログ系の `invalidateWorkViewQueries` は DLsite 通知を含まない。通知一覧の行は作品タイトルを表示する。
- Files の登録・解除・ID 再採番は FS・scan 診断・`["works"]` を無効化し、facet・タグ・スマートフォルダーを含まない。
- スキャン完了はタグ一覧と詳細を無効化しない。スキャンは meta の変更を取り込むため、両方が変わりうる。
- DLsite 未設定項目の一括適用は正本を書き換えるが、編集用 source キャッシュを残す。次の編集で CAS が失敗する。

無効化の helper は `features/scan`・`features/dlsite`・`features/library` にあり、形も「キー配列を返す純関数と実行 wrapper」と「Library の navigation state で分岐する手続き」が混在する。`features` 間の sibling import は禁止のため、Library の `DlsiteEditor` は DLsite の無効化を jotai atom 越しに呼んでいた（`dlsiteInvalidateAtom`）。新しい集計や表示を足すたびに、全入口を横断して更新漏れを探す必要がある。

## 決定

### 集約する範囲

作品を変更する API の呼び出しと、その操作に必須のキャッシュ更新を、操作ごとに 1 つの hook（React 外から呼ぶものは関数）として共通モジュールが提供する。画面はこの hook を経由して作品を変更し、無効化するキーの集合を知らない。

共通モジュールが所有するもの:

- 変更 API の呼び出し（mutationFn）
- 成功時の必須キャッシュ更新（source・詳細への書き戻し、無効化、削除）
- 正本変更が失敗したときの詳細の再取得（CAS 不一致後に最新を読み直すため）

画面側に残すもの:

- 選択解除、遷移、ダイアログの開閉、トースト、エラー文言
- Library の表示中一覧への直接パッチや一覧 reset など、表示最適化
- Files の表示中ディレクトリの再取得など、画面の表示状態
- DLsite 一括取得ジョブと SSE の寿命管理（TASK-448.3 の範囲）

画面の後処理は、hook 定義側の `onSuccess`（必須更新）が完了してから走る。書き方は後処理の種類で分ける。

- アンマウント後も必要な後処理（グローバル atom の更新、`QueryClient` の操作、親への結果通知、トースト）は、`mutateAsync` を `await` した後に書き、reject は必ず `catch` する。`mutateAsync` の Promise は呼び出し元がアンマウントされても解決する。
- `mutate(variables, { onSuccess })`（`mutateAsync` の第 2 引数を含む）の呼び出し単位の callback は、ダイアログを閉じるなど UI ローカルな state の更新に限る。TanStack Query は observer がアンマウントされるとこの callback を呼ばない。アンマウント済みのコンポーネントのローカル state は `await` の後で更新しない。

### 配置

`client/src/entities/work/model/` に置く。

- `workCacheUpdates.ts`: 操作ごとの必須キャッシュ更新関数。`QueryClient` だけを受け取る純粋な手続きで、React に依存しない。
- `workMutations.ts`: 操作ごとの mutation hook。mutationFn と `workCacheUpdates.ts` の関数を結ぶ。

`features/work-management` は新設しない。Library・Files・Scan・DLsite のすべてから sibling import なしで使えるのは `entities` 以下であり、`shared` はドメイン非依存の層なので置かない。既存の `entities/work/invalidateWorkViewQueries.ts` はこのモジュールへ吸収して削除する。

変更 API のうち `features` にあるもの（`createWork`・`reassignIdentityConflict` は `features/files/api.ts`、`registerScanCandidates` は `features/scan/api.ts`）は `entities/work/api.ts` へ移す。読取り専用の API は移さない。

### navigation 型を参照しない

共通モジュールは Library の `LibraryViewState` など navigation の型・atom を import しない。`LibraryViewState` は `features/library` にあり、`entities` から `features` への import はレイヤ境界チェック（`scripts/layer-boundary-rules.mjs`）が禁止するため、この制約は機械的に守られる。表示中の一覧に関する情報は、次節の契約を通じて query key と関数としてだけ受け取る。

### 表示最適化の契約

表示最適化のオプションを持つのは bookmark だけとする。bookmark は一覧の並びや所属を変えない場合が多く、再取得による一覧の揺れを避ける価値がある。

```ts
interface ActiveListCacheHandler {
  queryKey: QueryKey;
  apply: (
    queryClient: QueryClient,
    change: { workId: string; bookmarked: boolean },
  ) => void | Promise<void>;
}

function useBookmarkWorkMutation(options?: {
  activeList?: ActiveListCacheHandler | null;
}): UseMutationResult<{ bookmarked: boolean }, Error, { workId: string; bookmarked: boolean }>;
```

- `activeList` を渡さない場合、共通モジュールは必須更新をすべて自分で行う。
- `activeList` を渡した場合、画面は `apply` の中で `queryKey` の一覧を新しい値へ揃える責任を負う。直接パッチでも reset でもよい。共通モジュールは `apply` の完了を待ち、その `queryKey` だけを無効化の対象から外す。それ以外の一覧は必須更新どおり無効化する。
- パッチと reset のどちらを選ぶかは、表示中のスマートフォルダー・検索・ソートを知る画面が決める。Library は、条件がお気に入りに依存するスマートフォルダーでは所属が変わりうるので reset、それ以外では該当行を直接パッチする。

meta 編集、登録、登録解除、DLsite 適用には再取得を省略するオプションを設けない。これらは検索・ソート・所属・件数を変えうるため、画面が一部を直接パッチしても、再取得を省略してよい一覧を画面の文脈から正しく判定できない。

### 公開 API

mutation hook は `UseMutationResult` をそのまま返す。

| hook / 関数                            | API                                                  | 用途                                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `usePatchWorkSourceMutation()`         | `patchWorkSource`                                    | 作品ページのタイトル・関連URLの保存と取り消し、外したタグの取り消し（tags 全置換）、DLsite情報の適用の取り消し（タイトル・タグ・関連URLを1回で） |
| `useRenameWorkMutation()`              | `getWorkEditSnapshot` → `patchWorkSource`            | Scan のインラインタイトル編集                                                                                                                    |
| `useAddWorkTagMutation()`              | `addWorkTag`                                         | 作品ページのタグ追加                                                                                                                             |
| `useRemoveWorkTagMutation()`           | `removeWorkTag`                                      | 作品ページのタグ削除と、追加したタグの取り消し                                                                                                   |
| `useProjectWorkSourceMutation()`       | `projectWorkSource`                                  | 投影の再試行（`SourceProjectionNotice`）                                                                                                         |
| `updateCachesAfterPlaybackPrepared()`  | （呼び出し側が `prepareWorkPlayback` を実行）        | 再生開始時の投影反映。App の再生要求の競合判定と組む                                                                                             |
| `updateCachesAfterResumeSave()`        | （再生の保存が `saveResumePosition` の成功後に呼ぶ） | 再開位置の保存・聴了のリセット                                                                                                                   |
| `markWorkDetailStaleAfterResumeSave()` | （定期の保存が `saveResumePosition` の成功後に呼ぶ） | 定期の再開位置の保存。詳細は差し替えず stale にするだけ（`invalidateFresh`、exact・`refetchType: "none"`）。開いている作品ページを描き直さない   |
| `updateCachesAfterLastPlayed()`        | （再生が `updateLastPlayed` の成功後に呼ぶ）         | 最終再生の更新                                                                                                                                   |
| `useBookmarkWorkMutation(options)`     | `patchWorkBookmark`                                  | bookmark                                                                                                                                         |
| `useClearPlayHistoryMutation()`        | `clearPlayHistory`                                   | 作品ページの再生履歴の消去。結果は消す前の値（失敗時は一覧系・グループの値・件数・詳細(id) を無効化）                                            |
| `useRestorePlayHistoryMutation()`      | `restorePlayHistory`                                 | 消した再生履歴の取り消し（失敗時は一覧系・グループの値・件数・詳細(id) を無効化）                                                                |
| `useRegisterWorkMutation()`            | `createWork`                                         | Files の単体登録ダイアログ                                                                                                                       |
| `useRegisterScanCandidatesMutation()`  | `registerScanCandidates`                             | Scan の候補一括登録                                                                                                                              |
| `updateCachesAfterLibraryScan()`       | （スキャンジョブの完了通知）                         | スキャン完了                                                                                                                                     |
| `useUnregisterWorkMutation()`          | `deleteWork`                                         | 単体の登録解除（Library・Files）                                                                                                                 |
| `useUnregisterMissingWorksMutation()`  | `unregisterMissingWorks`                             | missing 作品の一括登録解除                                                                                                                       |
| `useReassignWorkIdentityMutation()`    | `reassignIdentityConflict`                           | ID 重複の別作品取り込み                                                                                                                          |
| `useUpdateDlsiteLinkageMutation()`     | `updateDlsiteState`                                  | RJ コード保存、連携しない切替                                                                                                                    |
| `useFetchDlsitePreviewMutation()`      | `fetchDlsiteInfo`                                    | DLsite 情報の取得（取得キャッシュが更新される）                                                                                                  |
| `useApplyDlsiteInfoMutation()`         | `applyDlsiteInfo`                                    | DLsite 情報の単体適用                                                                                                                            |
| `updateCachesAfterWorkReload()`        | `reloadWork`                                         | 作品単位の読み直し（データ不整合の解消）                                                                                                         |
| `updateCachesAfterDlsiteSyncFetch()`   | `fetchDlsiteInfo`・`fetchDlsiteInfoByCode`           | DLsite の同期取得（作品ページの取得、Files の取得）                                                                                              |
| `updateCachesAfterDlsiteFetch()`       | （取得ジョブの終端通知）                             | DLsite 取得ジョブの終端                                                                                                                          |

`usePatchWorkSourceMutation`・`useRenameWorkMutation`・タグ追加/削除・`useBookmarkWorkMutation` は、失敗時に詳細（`["work", id]` 完全一致）を無効化する。

### 操作ごとの必須更新

キーの略記は次のとおり。

- 詳細(id): `["work", id]` 完全一致。source: `["work", id, "source"]`。作品キャッシュ(id): `["work", id]` 前方一致（詳細と source）。全詳細: `["work"]` 前方一致
- 一覧系: `["works"]` 前方一致（一覧、総件数、スキャンの新規件数、missing 件数）
- 一覧: 一覧系のうち `WORK_QUERY_KEYS.list(params)` の形のもの、および `["smartFolderWorks"]` 前方一致
- グループの値: `["smartFolderGroups"]` 前方一致（スマートフォルダーの値一覧・「＋絞り込み」の候補）。タグ: `["tags"]`。SF: `["smartFolderWorks"]`、スマートフォルダーの定義の一覧 `["smartFolders"]`、その下の件数 `["smartFolders", "counts"]`。FS: `["fs"]`。診断（要対応）: `["scan", "diagnostics"]`（ID重複・読み取り失敗・アクセス不可・データ不整合・行方不明）。直近のスキャン結果: `["scan", "last"]`
- `queryFn` は TanStack Query の `signal` を受け取って API 関数（`getParsed` の `signal`）まで渡す。購読が外れたあとも取得が続き、古い応答が無効化の印を戻すのを防ぐ。取得の寿命を手で管理するクエリ（`enabled: false` で明示的に取り直すもの）は除く
- 無効化は `invalidateFresh`（`shared/api`）を通す。初回取得中（data なし）の取得は進行中の取得へ合流して変更前の応答が残るので、先に取り消して変更後の値で取り直す
- 登録の集合: 一覧系・グループの値・タグ・SF・FS・診断・直近のスキャン結果を無効化し、未登録の候補（`["scan", "candidates"]`）を取り直す

| 操作                                                                                                   | 必須更新                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| meta 編集（作品ページのその場の編集・タグ追加/削除・インラインタイトル・投影の再試行）                 | source へ応答の snapshot を書き戻し、投影が済んでいる（published）ときだけ、詳細(id) の title・tags・urls を snapshot の値へ書き換える。詳細(id)・一覧系・グループの値・タグ・SF・診断を無効化                                                                                                                                                                                       |
| 再生開始時の投影反映                                                                                   | 詳細(id) へ応答の Work を書き戻す。スマートフォルダーの件数だけを無効化し（定義の一覧は取り直さない）、開いている一覧は動かさない（[ADR-0040](0040-smart-folder-condition-tree.md)「件数」で改訂）                                                                                                                                                                                   |
| 再開位置の保存・聴了のリセット                                                                         | 一時停止・停止・トラック切り替え・作品切り替え・聴了・エラー・離脱時の保存の成功後、詳細(id) の `resume` を保存した値へ直接差し替える（同じ値なら書かない）。再生中5秒ごとの保存の成功では詳細を差し替えず stale にするだけで（`refetchType: "none"`）、作品ページを描き直さない。一覧系・グループの値・件数は `resume` を持たないので触らない。失敗時は書かない（サーバーの値が正） |
| 最終再生の更新                                                                                         | 詳細(id) の `lastPlayedAt` を、サーバーの応答値が現在より新しいときだけ直接差し替え、スマートフォルダーの件数を無効化する。一覧系の一覧とグループの値は取り直さず stale にするだけ（`refetchType: "none"`）。再生中に開いている並びをトラックごとに動かさず、次に表示したときに取り直す                                                                                              |
| bookmark                                                                                               | 詳細(id) の `bookmarked` を応答値へ書き換える。一覧・グループの値・スマートフォルダーの件数を無効化（画面が引き受けた key を除く。お気に入りはグループの値の件数・総時間に効く）                                                                                                                                                                                                     |
| 再生履歴の消去・取り消し                                                                               | 詳細(id) の `resume`・`lastPlayedAt` を直接差し替える。一覧系・グループの値・スマートフォルダーの件数を無効化。消去・取り消しのどちらも、失敗時は詳細(id) と、成功時と同じ一覧系・グループの値・スマートフォルダーの件数を無効化（直接の差し替えはしない）                                                                                                                           |
| 登録（候補一括・Files 単体）                                                                           | 登録の集合に加え、全詳細を無効化（再登録で古い詳細・sourceRevision を残さない）                                                                                                                                                                                                                                                                                                      |
| スキャン完了                                                                                           | 登録の集合に加え、全詳細を無効化                                                                                                                                                                                                                                                                                                                                                     |
| 登録解除（単体）                                                                                       | 登録の集合を無効化。詳細(id)・source(id) は消さず、observer が外れた後の gc に任せる（表示中に消すと同じキーが作り直されて 404 になる）                                                                                                                                                                                                                                              |
| 登録解除（missing 一括）                                                                               | 登録の集合を無効化。残る作品の詳細は変わらないため触らない                                                                                                                                                                                                                                                                                                                           |
| 作品単位の読み直し                                                                                     | 詳細(id)・source(id) を無効化。登録の集合を無効化                                                                                                                                                                                                                                                                                                                                    |
| ID 再採番                                                                                              | source(新 id) へ応答の snapshot を書き戻す。全詳細と、登録の集合を無効化                                                                                                                                                                                                                                                                                                             |
| DLsite 単体（コード保存・連携しない切替・情報適用）                                                    | meta 編集と同じ（source と、投影が済んでいれば詳細(id) の title・tags・urls を書き戻し、詳細(id)・一覧系・グループの値・タグ・SF・診断を無効化）                                                                                                                                                                                                                                     |
| DLsite の同期取得（作品ページの取得・Files の取得）                                                    | 成否にかかわらず、同じ RJ コードの作品の詳細(id)・一覧系・グループの値・タグ・SF・診断を無効化。キャッシュ済みの候補一覧にその RJ コードの候補があるときだけ未登録の候補を取り直す                                                                                                                                                                                                   |
| DLsite 取得ジョブの終端                                                                                | 取得した RJ コードの作品の詳細(id)、一覧系・グループの値・タグ・SF・診断を無効化。結果が分からないコード（`known` が false）があるときだけ、未登録の候補（`["scan", "candidates"]`）を取り直す                                                                                                                                                                                       |
| スマートフォルダー自身の変更（作成・既定の追加・削除・削除の取り消し・既定のソート（作品・値）・名前） | スマートフォルダー一覧 `["smartFolders"]` だけを無効化する。作品の一覧・グループの値は変わらない                                                                                                                                                                                                                                                                                     |
| スマートフォルダーの定義の保存（条件・グループ分けを含む。検索の上書きとその「元に戻す」もここ）       | スマートフォルダー一覧を無効化し、更新されてからそのフォルダーの `["smartFolderWorks", id]`・`["smartFolderGroups", id]` だけを無効化する                                                                                                                                                                                                                                            |
| スマートフォルダーの並べ替え                                                                           | 応答の全件で `["smartFolders"]` を書き換える（取り直さない）                                                                                                                                                                                                                                                                                                                         |

meta 編集と DLsite 単体適用では source を無効化しない。応答の snapshot が確定済みの編集基準であり（ADR-0025）、再取得すると編集中のダイアログの基準がずれる。詳細(id) の書き戻しは、表示が詳細を見ているため、無効化の取り直しが終わる前に古い値へ戻って見えるのを防ぐ。投影が保留のときは取り直しも古い値を返すので、書き戻さない（新しい値が一瞬出て古い値へ戻るちらつきになる）。作品ページの編集の mutation（`awaitViews: false`）は、この書き戻しまでで解決し、無効化の完了は待たない。失敗したときも、詳細(id) の無効化は始めるが完了を待たない。

未登録の候補（`["scan", "candidates"]`）は直近スキャンのスナップショットで、登録の集合を無効化する操作はサーバーから取り直す。DLsite 取得ジョブは、終端を見られなかったコードがあるときだけ、取得結果を候補の行へ反映するため取り直す（[ADR-0033](0033-dlsite-fetch-before-register.md)）。

必須更新は操作ごとの関数として `workCacheUpdates.ts` に定義する。共通部分は非公開の関数で組み立ててよいが、操作とキー集合の対応表をデータとして宣言する形にはしない。操作ごとに書き戻し・削除・無効化の組合せが異なり、表にすると例外の列が増えるためである。スマートフォルダー自身の変更の3行は作品を変えないので、`workCacheUpdates.ts` ではなく Library の `useSmartFolderEditor` が担う。タグ prefix 定義の変更（作成・更新・並び替え・削除）も作品を変えないので、`entities/tag/model/tagPrefixMutations.ts` が持ち、prefix 定義の一覧とその候補（`TAG_QUERY_KEYS.prefixes()` の前方一致）だけを取り直す。

### DLsite の無効化経路

DLsite の必須更新は `entities/work/model` に置くため、作品ページの `WorkDlsiteField` が使う `useDlsiteLink` は共通モジュールを直接呼べる。`DlsiteJobRuntime`（`features/dlsite`）も取得ジョブの終端で `updateCachesAfterDlsiteFetch` を直接呼ぶ。atom 越しに無効化関数を渡す `dlsiteInvalidateAtom` と `useDlsiteInvalidation` は利用者がいなくなるため削除する。取得ジョブの追跡と操作は `entities/dlsite` の `dlsiteJobStore` が持つ。

## 帰結

- 作品を変更する画面は、操作に対応する hook を呼ぶだけで必須更新を満たす。新しい集計や表示を足すときは、`workCacheUpdates.ts` の該当操作を直せば全入口に効く。
- 文脈に挙げた更新漏れは、この一覧に揃えることで解消する。Library の登録解除でグループの値・タグ・SF・FS・診断が、インラインタイトル編集でグループの値・タグ・SF が、スキャン完了でタグと詳細が、それぞれ更新されるようになる。再取得の回数は増えるが、observer のない query は stale 化だけで再取得しない。
- bookmark 以外の操作では、画面が一覧の再取得を省略できない。一覧の揺れを抑える最適化が必要になった場合は、その操作についてこの ADR の契約を拡張する。
- `features/scan/model/libraryInvalidation.ts`、`features/dlsite/model/dlsiteInvalidation.ts`、`entities/work/invalidateWorkViewQueries.ts`、Library の `staleInactiveListCaches` は削除する。Library に残るのは、表示中の一覧 key を組み立てる処理と、パッチか reset かの選択だけである。
- query key の階層は変えない。「一覧」の判定は `WORK_QUERY_KEYS.list(params)` の形と `["smartFolderWorks"]` 前方一致で行う。
- 必須更新の検証は `QueryClient` へ直接キャッシュを置き、操作後の無効化・書き戻し・削除を確かめる単体テストで行う。
