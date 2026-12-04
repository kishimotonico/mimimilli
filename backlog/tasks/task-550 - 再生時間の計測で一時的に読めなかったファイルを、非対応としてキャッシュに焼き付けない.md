---
id: TASK-550
title: 再生時間の計測で一時的に読めなかったファイルを、非対応としてキャッシュに焼き付けない
status: Done
assignee: []
created_date: '2026-12-04 20:22'
updated_date: '2026-12-04 21:07'
labels:
  - scan
  - bug
dependencies: []
priority: medium
ordinal: 698000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
server/src/adapters/real/probe.ts は、EMFILE/ENFILE 以外の例外（EACCES、EBUSY、EIO、ネットワークドライブの一時的な失敗など）をすべて duration_sec=null（非対応）として audio_probe_cache に書く。キャッシュは (path, size, mtime) が一致する限り使われ、増分スキャン・再生準備（workProbe.ts の liveFileProbeMap）・トラック構成を変えない編集（reuseProbeCache）では計り直さない。フルスキャンまで再生時間が『不明』のまま残り、利用者にはそれが伝わらない。Windows でほかのアプリがファイルを開いているときなどに起こりうる。方針: ファイルを読めなかった（OS のエラーコードを持つ）失敗は、その回だけ不明として扱いキャッシュに書かない。music-metadata が形式として解析できなかった失敗だけを非対応としてキャッシュする。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 OS のエラーコードを持つ読み込みの失敗は audio_probe_cache に書かれず、その回の再生時間は不明として扱われる
- [x] #2 形式として解析できなかったファイルは、これまでどおり非対応としてキャッシュされ、次からは計り直さない
- [x] #3 一時的に読めなかったファイルは、次の再生準備か次の増分スキャンで計り直され、読めれば再生時間が入る
- [x] #4 上の3点を server のテストで押さえる
- [x] #5 pnpm check && pnpm test が通る
<!-- AC:END -->
