import { describe, expect, it, vi } from "vitest";
import { createRefreshGate } from "../../src/features/playlist/model/refreshGate";

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("createRefreshGate", () => {
  it("重なった編集は、すべて終わってから1回だけ取り直す", async () => {
    const refresh = vi.fn(async () => {});
    const gate = createRefreshGate(refresh);
    const a = deferred();
    const b = deferred();
    const first = gate.run(() => a.promise);
    const second = gate.run(() => b.promise);
    a.resolve();
    await first;
    expect(refresh).not.toHaveBeenCalled();
    b.resolve();
    await second;
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("失敗した編集があっても、送信中の別の編集が残るあいだは取り直さない", async () => {
    const refresh = vi.fn(async () => {});
    const gate = createRefreshGate(refresh);
    const a = deferred();
    const b = deferred();
    const failing = gate.run(() => a.promise).catch(() => "failed");
    const running = gate.run(() => b.promise);
    a.reject(new Error("x"));
    expect(await failing).toBe("failed");
    expect(refresh).not.toHaveBeenCalled();
    b.resolve();
    await running;
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("取り直しの最中に始めた編集の後にも、もう一度取り直す", async () => {
    const release = deferred();
    const refresh = vi.fn(() =>
      refresh.mock.calls.length === 1 ? release.promise : Promise.resolve(),
    );
    const gate = createRefreshGate(refresh);
    const first = gate.run(async () => {});
    await Promise.resolve();
    const second = gate.run(async () => {});
    release.resolve();
    await Promise.all([first, second]);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
