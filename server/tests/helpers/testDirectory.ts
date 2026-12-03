import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "bun:test";
import { appendSuppressedError } from "../../src/lib/suppressedError.ts";

export interface TestResourceScope {
  own<T extends { close(): void | Promise<void> }>(resource: T): T;
  ownFn<T>(resource: T, close: (resource: T) => void | Promise<void>): T;
  cleanup(): Promise<void>;
}

async function runClosersSafely(
  closers: Array<() => void | Promise<void>>,
): Promise<unknown | undefined> {
  let primaryError: unknown;
  for (let index = closers.length - 1; index >= 0; index -= 1) {
    try {
      await closers[index]!();
    } catch (error) {
      if (primaryError === undefined) {
        primaryError = error;
      } else {
        appendSuppressedError(primaryError, error);
      }
    }
  }
  return primaryError;
}

export function makeTestScope(): TestResourceScope {
  const closers: Array<() => void | Promise<void>> = [];
  return {
    own<T extends { close(): void | Promise<void> }>(resource: T): T {
      closers.push(() => resource.close());
      return resource;
    },
    ownFn<T>(resource: T, close: (resource: T) => void | Promise<void>): T {
      closers.push(() => close(resource));
      return resource;
    },
    async cleanup(): Promise<void> {
      const primaryError = await runClosersSafely(closers.splice(0));
      if (primaryError !== undefined) {
        throw primaryError;
      }
    },
  };
}

export interface TestDirectory extends TestResourceScope {
  path: string;
}

export interface TestDirectoryOptions {
  /** true なら呼び出し側が cleanup() を呼ぶ。テストランナー外（smoke）や、呼び出したスコープより長く使う場合に指定する */
  manual?: boolean;
}

/**
 * os.tmpdir() 配下にテスト専用ディレクトリを作る。
 * 呼び出したスコープ（テスト本体ならそのテスト、describe・ファイル直下ならその終了）の終わりに自動で消す。
 * 後始末の失敗は、同じスコープの残りの afterAll を止めないよう microtask から再送出する（直列でも --parallel でもプロセスが失敗で終わる）。
 * beforeAll・beforeEach の中で呼ぶと、登録した afterAll がその直後（テストより前）に走ってディレクトリが消える。フックの中では manual: true にして自分で cleanup() を呼ぶ。
 * 資源を閉じる順序が要るときも cleanup() を呼べる（2回目以降は何もしない）。
 */
export function makeTestDirectory(name: string, options: TestDirectoryOptions = {}): TestDirectory {
  const path = mkdtempSync(join(tmpdir(), `mimimilli-${name}-`));
  const scope = makeTestScope();
  scope.ownFn(path, (target) => rmSync(target, { recursive: true, force: true }));
  const directory: TestDirectory = {
    path,
    own: scope.own.bind(scope),
    ownFn: scope.ownFn.bind(scope),
    cleanup: scope.cleanup.bind(scope),
  };
  if (!options.manual) {
    afterAll(async () => {
      try {
        await directory.cleanup();
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    });
  }
  return directory;
}
