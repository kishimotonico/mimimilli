---
id: TASK-572.3
title: 検索条件の型 LibraryQuery と欄のスキーマ・木への写し・比べ方を shared に置く
status: Done
assignee: []
created_date: '2026-12-07 09:33'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - shared
dependencies:
  - TASK-572.1
  - TASK-572.2
parent_task_id: TASK-572
priority: high
ordinal: 727000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.1・TASK-572.2。画面に見える変化はない。

shared/src/libraryQuery.ts に検索条件の型・欄のスキーマ・欄の定義の表・木への写し・比べ方を置く。新しいスキーマは今の conditionSchema と別の名前で足し、旧スキーマには触らない（消すのは TASK-572.7）。

型（API・DB・route の型の正本）:
```ts
type TagTerm = { kind: "tag"; tag: NormalizedTag } | { kind: "under"; path: TagPath };
type DateCond = { kind: "within"; days } | { kind: "before"; days } | { kind: "range"; from: IsoDate | null; to: IsoDate | null };
type KeywordTerm = { text: string; exclude: boolean };
interface LibraryQuery {
  keyword: KeywordTerm[] | null;            // 打った順。空の配列は持たず null
  tags: { all: TagTerm[]; none: TagTerm[] }; // none は画面で NOT
  added: DateCond | { kind: "year"; year: string } | null;
  lastPlayed: DateCond | { kind: "exists" } | { kind: "missing" } | null;
  duration: { minMin: number | null; maxMin: number | null } | null; // 分の整数
  bookmarked: boolean | null;
  error: boolean | null;
  extra: Condition | null;                  // 画面の「条件式」。検証と正規化は TASK-572.4
}
type QueryField = "keyword" | "tags" | "added" | "lastPlayed" | "duration" | "bookmarked" | "error" | "extra";
EMPTY_QUERY, libraryQuerySchema（strict）, queryToCondition(query, group?), sameQuery, changedFields(saved, current), extraParts(extra)
```

欄の検証:
- キーワード: `parseKeyword(text): KeywordTerm[]` と `formatKeyword(terms)` を shared に置く。空白（半角・全角）で区切り、`"…"` は1語。`-` で始まる語は除外（`-"耳かき 雨"` はフレーズの除外、`"-雨"` は - を含む語、`-` だけは捨てる、語の途中の - はふつうの文字）。語頭の全角 `－`（U+FF0D）と長音 `ー`（U+30FC）も除外の印。引用符は `"`・`＂`・`“`・`”` を受け、開き閉じの組み合わせは問わない。formatKeyword は打った順のまま、除外する語に `-`、空白を含む語・`-`・`－`・`ー` で始まる含む語に `"…"` を付け、`－`・`ー` は `-` で出す。スキーマでは、引用符を含む語と前後に空白のある語は 400、空の語は落とし、japaneseSortKey で畳んだキーと印が同じ語は後を落とし、含むと除外の両方にあれば 400。含む語と除外する語を合わせて10語まで。語が無ければ null
- タグ: normalizeTag・normalizeTagPath を通す。同じタグ・パスが all と none の両方にあれば 400、同じ側の重複は1つに。all と none を合わせて80まで。tags の未知のキー（旧 any）は strict で 400
- 日付: 実在する YYYY-MM-DD で 1970-01-01〜9998-12-31、年は 1970〜9998。範囲は両方 null・from が to より後なら 400。日数は 1..36500
- 長さ: 分の整数 0..6000。両方 null なら null、下限 > 上限なら 400。両端を含む
- スキーマは並べ替えない（入れた順を保つ）

欄の定義の表 `QUERY_FIELDS: Record<QueryField, { schema; isEmpty; toConditions; same }>`（absorb は TASK-572.4 で足す）。欄を足したときの書き忘れを型で見つける。

queryToCondition の写し方（ルートの and の子として並べる）: keyword は語ごとに `text{q}`、除外は `not(text{q})`。tags.all は `tag{t}`・`tagUnder{path}`、none は `not(…)`。added は `added{op, days}`・`addedYear{year}`・`addedRange`。lastPlayed は `played`・`not(played)`・`played{op, days}`・`playedRange`。duration は `duration{gte, sec: 分×60}`・`duration{lte, sec}`。bookmarked・error は `bookmarked`・`hasError` か not。extra はそのまま1つの子。選んだ値は今の groupPredicate（shared/src/groupFilter.ts）。

比べ方（sameQuery・changedFields）: どちらも正規形どうし。tags の all・none は集合、キーワードは含む語・除外する語をそれぞれ畳んだキーの集合（打った順の違いは同じ）、extra はルートの子の集合で子どうしは木の構造。added・lastPlayed は種類と値、duration は下限と上限、bookmarked・error は値。

形の判定ヘルパー（isBookmarkedOnly・isHasErrorOnly・singleTagOf・usesBookmarked。condition.ts）は検索条件を見る関数として libraryQuery.ts に用意する（usesBookmarked は extra の中も見る）。旧ヘルパーの削除は TASK-572.7。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 検証を通る語の並び terms すべてで parseKeyword(formatKeyword(terms)) が terms と等しいことを性質のテストで確かめる
- [x] #2 引用符を含む語・前後に空白のある語・含むと除外の両方にある語・11語目が、キーワードの欄の検証で 400 になる
- [x] #3 欄ごとの境界（日数 0 と 36501、1969 年と 9999 年、実在しない日付、from が to より後、長さ 6001 分、下限 > 上限、81個目のタグ、all と none の同じタグ、tags の未知のキー）が 400 になる
- [x] #4 全部の欄を上限まで埋めた検索条件と選んだ値で queryToCondition を呼び、ルートの子が100以下になる単体テストがある
- [x] #5 sameQuery と changedFields が、タグの順・キーワードの打った順・extra のルートの子の順の違いを同じとみなす
- [x] #6 QUERY_FIELDS が Record<QueryField, …> で、欄を1つ足すと型検査で書き忘れが分かる
- [x] #7 pnpm check と pnpm test が通る
<!-- AC:END -->
