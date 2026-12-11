---
id: TASK-582.1
title: 作品内の構成を variant に改名し、既定の構成を選ぶ処理を1つにする
status: Done
assignee: []
created_date: '2026-12-10 17:49'
updated_date: '2026-12-10 18:04'
labels:
  - player
dependencies: []
parent_task_id: TASK-582
priority: high
ordinal: 748000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0051 の改名表のとおり、shared・server・client・fixture・catalog と user の migration・mimimilli.json のキーを variant に変える。selectDefaultVariant 以外で既定の構成を選んでいる手書き箇所を置き換える。variants・defaultVariantId を省略できないキーにする。requirements-v4.md と HANDOFF.md の作品内の構成の意味の「プレイリスト」を「バージョン」に書き換える。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 rg -i 'playlist' shared server client（node_modules・過去の migration ファイル・drizzle の meta を除く）が0件になる
- [x] #2 catalog migration で playlists→variants、tracks.playlist_id→variant_id、works.default_playlist_id→default_variant_id を ALTER TABLE … RENAME で改名し、user migration で resume_playlist_id→resume_variant_id を改名する。既存の値が残ることを migration のテストで確かめる
- [x] #3 variants か defaultVariantId が無い mimimilli.json は、スキャンで「メタファイル不正」になる（テストあり）
- [x] #4 既定の構成を選ぶのは selectDefaultVariant だけになる（scanRegister・usePlayWork・resolveResume・useWorkPlayback・fixture の playback の手書きが消える）
- [x] #5 ADR-0051 の jq フィルターを旧キーの mimimilli.json（フォルダー作品と単体ファイル作品）に当てると新しいスキーマで読める（テストか、手で当てた結果を報告に載せる）
- [x] #6 docs/requirements-v4.md と docs/HANDOFF.md で作品内の構成を「バージョン」、キーを variants・defaultVariantId にしている。作品横断のプレイリストの記述は残す
- [x] #7 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
