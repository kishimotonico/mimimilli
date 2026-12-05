import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach } from "bun:test";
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

let testRunning = false;
let testDirectories: TestDirectory[] = [];

/**
 * テストの中で作ったディレクトリを、そのテストの終了時に作成の逆順で片付ける。
 * t.after は登録順に全部走り終わってから動くので、t.after で閉じる資源より後に消える。
 * node:test のテストの中で afterAll を登録しても await を含む後始末が完了しないため、テスト単位のフックで片付ける。
 * tests/preload.ts から1回だけ呼ぶ。
 */
export function installTestDirectoryHooks(): void {
  beforeEach(() => {
    testRunning = true;
  });
  afterEach(async () => {
    testRunning = false;
    const pending = testDirectories.splice(0).reverse();
    const errors: unknown[] = [];
    for (const directory of pending) {
      try {
        await directory.cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      throw errors.length === 1
        ? errors[0]
        : new AggregateError(errors, "テストディレクトリの後始末に失敗");
    }
  });
}

/**
 * os.tmpdir() 配下にテスト専用ディレクトリを作る。
 * 自動で消えるタイミングは作った場所で決まる。
 * - テストの中: そのテストの終了時（t.after の後、作成の逆順）。資源は directory.own で登録すると、削除の前に閉じる
 * - ファイル直下: ファイルの最後（afterAll）。登録順なので、資源を持つなら cleanup() で閉じる順序を揃える
 * - beforeAll・beforeEach の中: manual: true にして自分で cleanup() を呼ぶ
 * cleanup() は何度呼んでもよい（2回目以降は何もしない）。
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
  if (options.manual) return directory;
  if (testRunning) {
    testDirectories.push(directory);
  } else {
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
