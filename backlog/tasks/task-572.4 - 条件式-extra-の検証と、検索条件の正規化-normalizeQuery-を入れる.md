---
id: TASK-572.4
title: 条件式 extra の検証と、検索条件の正規化 normalizeQuery を入れる
status: Done
assignee: []
created_date: '2026-12-07 09:33'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - shared
  - server
dependencies:
  - TASK-572.3
parent_task_id: TASK-572
priority: high
ordinal: 728000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.3。画面に見える変化はない。

extra（条件式）の検証と、検索条件の正規化 normalizeQuery を入れる。

extra の検証（libraryQuerySchema の extra。今の「ルート直下の1段だけ」の savedConditionViolation・rootChildViolation・MAX_TREE_DEPTH はこの形に作り直す）:
- and・or・not の任意の入れ子を許す。深さ・子・述語・節は受け取った生の木（正規化の前）で数え、再帰に入る前に弾く
- 深さは extra の根の節を1段目として6段まで（not も1段、述語は数えない。queryToCondition が足す全体のルートの and は数えない）。1つの and・or の子は100（MAX_CONDITION_CHILDREN）まで、述語は合わせて200まで、節（and・or・not・述語）は合わせて400まで
- 空の or は根でも入れ子でも 400。入れ子の中の空の and も 400。根の空の and は extra なし（null）
- 述語の値は欄と同じ規則で検証し、範囲の外は 400（日数 1..36500、年と日付は 1970〜9998、タグとパスの正規化、長さの秒は 0..360000 の整数）。例外: text{q} の引用符は 400 にしない（欄へは寄せずに extra に残す）

normalizeQuery（server のスキーマ、DB からの読み出し、URL の読み込み、client の遷移関数がすべて通す）。手順:
1. 述語の値を正規化する（タグ・パス・キーワードの語）
2. not(not(x)) を x にする
3. and・or の各節で、(a) 同じ種類の子を平らにする → (b) 構造が同じ兄弟の後ろを落とす（今の dedupe）→ (c) 子が1つになればその子にする、の順。2 と 3 は木を下から上へ1回なめ、各節で子を正規化し終えてから当てる（or(a, a) は a、and(and(a, b), a) は and(a, b)、not(and(not(x))) は x）
4. extra をいちばん外側の and で項に分け、前から順に「欄へ寄せる規則」に当てる
5. 残った項が0なら null、1つならその項、2つ以上なら and

欄へ寄せる規則（QUERY_FIELDS に absorb(query, term): LibraryQuery | "same" | null を足す。queryToCondition のちょうど逆。extra の行は常に null）。総則: 寄せた結果が欄の検証を通らない・入りきらない項は残し、欄と同じ意味の項は捨てる。判定は前の項を寄せたあとの欄の値で行う（addedYear{2024} and addedYear{2025} は 2024 が欄、2025 が extra）。
| 項 | 寄せる先 | 残すとき | 捨てるとき |
| text{q} / not(text{q}) | keyword の含む語・除外する語の末尾 | 10語を超える、畳んだキーが反対側にある、語が引用符を含む | 同じ側にある |
| tag・tagUnder / not(…) | tags.all / tags.none | 80を超える、反対側にある | 同じ側にある |
| added{op,days}・addedYear・addedRange | added | 別の値がある | 同じ値 |
| played・not(played)・played{op,days}・playedRange | lastPlayed | 別の値がある | 同じ値 |
| duration{gte,sec} / {lte,sec} | 下限 / 上限（sec/60） | 60で割り切れない、別の値がある、下限 > 上限になる | 同じ値 |
| bookmarked・hasError（と not） | bookmarked・error | 反対の値がある | 同じ値 |
or・and を含む項、not(added{…}) のような欄の値と1対1でない否定は寄せない。

欄に直に書かれた値の衝突は 400、extra から寄せるときの衝突は 400 にせず extra に残す。× で欄を外したとき extra の同じ種類の項が欄へ上がるのは仕様。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 normalize(normalize(x)) == normalize(x) のテストに、or(a, a)、and(and(a, b), a)、not(and(not(x)))、含むと除外の同じタグ、11語目のキーワード、81個目のタグ、すでに値のある追加日の例が入っている
- [x] #2 QUERY_FIELDS の各欄で absorb に toConditions の出力を渡すと元の欄に戻る単体テストがある
- [x] #3 欄へ寄せる規則の表の「残すとき」「捨てるとき」の各行（引用符を含む text、60で割り切れない秒、not(added{…}) を含む）を単体テストで確かめる
- [x] #4 extra の深さ7段・子101・述語201・節401・空の or・入れ子の空の and が 400 になり、根の空の and は null になる
- [x] #5 最悪の形の木（ルートの子100で extra を先頭、extra は6段で各段の先頭の子に次の段、節400ちょうど）で、SQL が Expression tree is too large で落ちず core と同じ結果になる契約テストがある。契約テストは EvalContext.timeZone を明示して渡す
- [x] #6 任意の入れ子の extra と、欄と extra を混ぜた検索条件で core と SQL が同じ結果になる契約テストがある
- [x] #7 pnpm check と pnpm test が通る
<!-- AC:END -->
