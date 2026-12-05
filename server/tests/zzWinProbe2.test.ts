import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const HARNESS = join(import.meta.dir, "real/helpers/openDbHarness.ts");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? [p, ...walk(p)] : [p];
  });
}

function tryAll(label: string, dir: string): void {
  const failed: string[] = [];
  for (const p of walk(dir).reverse()) {
    try {
      rmSync(p, { recursive: true, force: true });
    } catch (error) {
      failed.push(`${p.slice(dir.length)}:${(error as { code?: string }).code}`);
    }
  }
  try {
    rmSync(dir, { recursive: true, force: true });
    console.log(`PROBE2 ${label}: dir rm OK, entries failed=[${failed.join(",")}]`);
  } catch (error) {
    console.log(
      `PROBE2 ${label}: dir rm FAIL ${(error as { code?: string }).code} entries failed=[${failed.join(",")}]`,
    );
  }
}

for (const executable of ["bun", process.execPath]) {
  test(`kill probe ${executable === "bun" ? "bun-on-path" : "execPath"}`, async () => {
    const dir = mkdtempSync(join(tmpdir(), "zzprobe2-"));
    const catalogPath = join(dir, "db", "catalog.sqlite");
    const userPath = join(dir, "db", "user.sqlite");
    const backupDir = join(dir, "backup");
    mkdirSync(join(dir, "db"), { recursive: true });
    const marker = join(dir, "marker");
    const proc = Bun.spawn([executable, HARNESS, catalogPath, userPath, backupDir, marker], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const start = Date.now();
    while (!existsSync(marker)) {
      if (Date.now() - start > 5000) throw new Error("marker timeout");
      await Bun.sleep(10);
    }
    proc.kill(9);
    await proc.exited;
    console.log(`PROBE2 ${executable} kill: exited code=${proc.exitCode}`);
    for (const wait of [0, 100, 500, 2000]) {
      if (wait > 0) await Bun.sleep(wait);
      const files = existsSync(dir)
        ? walk(dir)
            .map((p) => p.slice(dir.length))
            .join(",")
        : "gone";
      console.log(`PROBE2 after ${wait}ms files=${files}`);
      if (!existsSync(dir)) break;
      tryAll(`after wait ${wait}`, dir);
      if (!existsSync(dir)) break;
    }
    writeFileSync(join(tmpdir(), "zzprobe2.done"), "");
    rmSync(join(tmpdir(), "zzprobe2.done"), { force: true });
  });
}
