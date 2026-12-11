import { describe, expect, it } from "vitest";
import { sendInOrder } from "../../src/features/playlist/model/sendInOrder";

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("sendInOrder", () => {
  it("同じプレイリストの送信は、先に呼んだものが終わるまで始まらない", async () => {
    const log: string[] = [];
    const a = deferred();
    const first = sendInOrder("p", async () => {
      log.push("a:start");
      await a.promise;
      log.push("a:end");
    });
    const second = sendInOrder("p", async () => {
      log.push("b:start");
    });
    await Promise.resolve();
    expect(log).toEqual(["a:start"]);
    a.resolve();
    await Promise.all([first, second]);
    expect(log).toEqual(["a:start", "a:end", "b:start"]);
  });

  it("先の送信が失敗しても後ろは流れ、失敗は呼んだ側へ返る", async () => {
    const a = deferred();
    const failing = sendInOrder("p", () => a.promise);
    const next = sendInOrder("p", async () => "done");
    a.reject(new Error("x"));
    await expect(failing).rejects.toThrow("x");
    await expect(next).resolves.toBe("done");
  });

  it("別のプレイリストは待たない", async () => {
    const a = deferred();
    void sendInOrder("p", () => a.promise);
    await expect(sendInOrder("q", async () => "q")).resolves.toBe("q");
    a.resolve();
  });
});
