---
id: TASK-572.10
title: チップの部品（値札・NOT・条件式・キーワード）と TagText・truncateTag を作る
status: Done
assignee: []
created_date: '2026-12-07 09:35'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - client
  - ui
dependencies:
  - TASK-572.9
parent_task_id: TASK-572
priority: medium
ordinal: 734000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.9。

チップの部品とタグの文字列の描き方をそろえる。並べ方とポップオーバーは後のタスク。

タグの文字列（client/src/shared/ui/TagText.tsx の TagText）:
- タグの文字列をそのまま書く（cv/霧島レイ、aa/bb/cc/dd）。prefix をラベル（「CV」）に置き換えない
- prefix の部分（parseTag の prefix）は prefix の色（tagPrefixes の color）の通常の太さ。登録されていない prefix は既定の色
- スラッシュは --ink-3 の薄い色にし、前後に 0.15em の余白（margin-inline。CSS だけで、文字列に空白を入れない。コピーしても cv/霧島レイ）。値の中のスラッシュも同じ
- パターン cv/* の * は --ink-2。ツールチップは「cv/ で始まるタグすべて」
- 同じ場所に truncateTag(tag, maxChars): prefix は必ず残し、値は真ん中を省いて最後のスラッシュより後ろを残す（aa/bb/cc/dd/ee/ff/最後の段 → aa/bb/…/最後の段。後ろも長ければその末尾を省く）。スラッシュの無い値は末尾を省く
- 今の帯（FilterChipBand.tsx。prefix とスラッシュを太字にしている）と作品詳細のタグなど、タグを prefix の色で出すほかの場所も TagText にする

チップ（全種類で同じ中立色。地は --chip-bg 相当、枠は --line-strong。種類ごとの色分けはしない）:
- 「種類: 値」。頭（コロンを含む）は --ink-2、値は --ink-0。コロンは半角の : で、後ろの余白は 0.3em。位置の微調整はしない
- 値札: タグを含むときと選んだ値（タグのグループ）。ボタン本体は切らず、ボタンの中の2枚の層（枠の色の層と内側の地の層）に clip-path を掛けて作る。切り欠き 12px、穴は直径 5px で地の層の放射グラデーション
- NOT のチップ: 左の演算子のセル NOT と右の「タグ: ASMR」をつないだ1つの角丸。右は値札にしない。セルの地は --paper-3 相当（チップの地より1段濃い中立色）、右に --line-strong の 1px の区切り線、文字は大文字の NOT、右の部分と同じ書体の 600（同じ基準線にそろえる）、字間 0.04em、色 --ink-1。赤や警告の色は使わない。セルは表示だけで押せない（ホバーの変化もツールチップも無い）。truncateTag は値だけに掛ける
- 条件式のチップ: NOT と同じ部品で、左のセルは「条件式」、右に式（conditionSentence）。かっこと小文字の演算子は --ink-2
- キーワードのチップ: 頭は虫眼鏡（lucide の Search、今の I.search）、ツールチップは「キーワード」。ほかの条件にアイコンは付けない
- 全部のチップに ×。保存と違うチップは右端に --acc の点
- 幅の上限 16em（条件式は 24em、日付の範囲は上限なし）。はみ出すときは値の部分だけ省略して頭は残す
- 状態は四角い outline や影を使わず、枠の層の色と太さ・地の層の色で示す（値札と角丸で同じ）。ホバーは枠 --ink-2、ポップオーバーが開いているときは枠 --acc 1px、:focus-visible は枠 --acc 2px（地の層を 2px 内側に寄せる）と地 --acc-soft
- 取り消し線は除外に使わない（このアプリでは置き換えで消えるタグ・前のパスの意味ですでに使っている）

docs/design-system.md のライブラリ節に、チップの「種類: 値」の原則、値札の省略形、取り消し線を除外に使わない理由、タグの文字列の書き方を書く。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 TagText が prefix の色の通常の太さ、薄いスラッシュと余白で描き、選んでコピーした文字列がタグの文字列そのままになる
- [x] #2 truncateTag の単体テストで、prefix が残り、深いパスの真ん中が省かれ、最後の段が残る
- [x] #3 今の帯と作品詳細のタグが TagText で描かれている
- [x] #4 NOT のセルの文字が右の部分の文字と同じ基準線にあり、セルを押しても何も起きない
- [x] #5 値札・角丸・NOT・条件式のチップで、ホバー・ポップオーバーが開いている・キーボードのフォーカスの見え方が枠と地の色で出て、四角い輪が出ない（幅 400・1100、ライトとダークで確かめる）
- [x] #6 docs/design-system.md のライブラリ節にチップの原則とタグの文字列の書き方がある
- [x] #7 pnpm check・pnpm test・pnpm test:smoke が通る
<!-- AC:END -->





## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
AC #5 のダーク: tokens.css にダークのトークンが無い（design-system.md でも未実装）ため、ライトだけで確かめる。色はトークン経由だけで書き、ダークを足したときにそのまま効く形にする。チップの文字は --fs-body（12px）。モックはウィンドウ全体が 13px で、本文との比率を保つ。
<!-- SECTION:NOTES:END -->
