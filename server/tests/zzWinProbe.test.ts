import { existsSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "bun:test";
import { Database } from "bun:sqlite";
import sharp from "sharp";
import { openDb } from "../src/adapters/real/db.ts";

function tryRm(label: string, dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true });
    console.log(`PROBE ${label}: rm OK`);
  } catch (error) {
    console.log(`PROBE ${label}: rm FAIL ${(error as { code?: string }).code}`);
  }
}

function tmp(name: string): string {
  return mkdtempSync(join(tmpdir(), `zzprobe-${name}-`));
}

test("sqlite probe", () => {
  // A: rollback journal, write, close
  {
    const dir = tmp("a");
    const db = new Database(join(dir, "a.db"), { create: true });
    db.exec("CREATE TABLE t(x)");
    db.run("INSERT INTO t VALUES (1)");
    db.close();
    tryRm("A journal write close", dir);
  }
  // B: WAL, write, close
  {
    const dir = tmp("b");
    const db = new Database(join(dir, "b.db"), { create: true });
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t(x)");
    db.run("INSERT INTO t VALUES (1)");
    db.close();
    tryRm("B WAL write close", dir);
  }
  // C: WAL, query().all() (cached statement), close
  {
    const dir = tmp("c");
    const db = new Database(join(dir, "c.db"), { create: true });
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t(x)");
    db.run("INSERT INTO t VALUES (1)");
    db.query("SELECT * FROM t").all();
    db.close();
    tryRm("C WAL query.all close", dir);
  }
  // D: WAL, prepare().all() w/o finalize, close
  {
    const dir = tmp("d");
    const db = new Database(join(dir, "d.db"), { create: true });
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t(x)");
    db.prepare("SELECT * FROM t").all();
    db.close();
    tryRm("D WAL prepare.all nofinalize close", dir);
  }
  // E: WAL, prepare, finalize, close
  {
    const dir = tmp("e");
    const db = new Database(join(dir, "e.db"), { create: true });
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t(x)");
    const stmt = db.prepare("SELECT * FROM t");
    stmt.all();
    stmt.finalize();
    db.close();
    tryRm("E WAL prepare.all finalize close", dir);
  }
  // F: WAL, iterate partially (unfinished statement), close
  {
    const dir = tmp("f");
    const db = new Database(join(dir, "f.db"), { create: true });
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t(x)");
    db.run("INSERT INTO t VALUES (1)");
    db.run("INSERT INTO t VALUES (2)");
    const it = db.query("SELECT * FROM t").iterate();
    it.next();
    let threw = "";
    try {
      db.close(true);
    } catch (error) {
      threw = String(error);
    }
    console.log(`PROBE F close(true) threw: ${threw}`);
    tryRm("F WAL partial iterate close", dir);
  }
  // G: ATTACH, WAL, close both
  {
    const dir = tmp("g");
    const u = new Database(join(dir, "u.db"), { create: true });
    u.exec("PRAGMA journal_mode = WAL");
    u.exec("CREATE TABLE t(x)");
    const c = new Database(join(dir, "c.db"), { create: true });
    c.exec("PRAGMA journal_mode = WAL");
    c.run("ATTACH DATABASE ? AS user", [join(dir, "u.db")]);
    c.query("SELECT * FROM user.t").all();
    c.close();
    u.close();
    tryRm("G attach WAL close", dir);
  }
  // H: WAL readonly open + attach (dbSeparation style)
  {
    const dir = tmp("h");
    const u = new Database(join(dir, "u.db"), { create: true });
    u.exec("PRAGMA journal_mode = WAL");
    u.exec("CREATE TABLE t(x)");
    u.close();
    const c = new Database(join(dir, "c.db"), { create: true });
    c.exec("PRAGMA journal_mode = WAL");
    c.exec("CREATE TABLE s(x)");
    c.close();
    const r = new Database(join(dir, "c.db"), { readonly: true });
    r.run("ATTACH DATABASE ? AS user", [join(dir, "u.db")]);
    r.query("SELECT * FROM user.t").all();
    r.close();
    tryRm("H readonly attach close", dir);
  }
});

test("openDb probe", () => {
  {
    const dir = tmp("i");
    const db = openDb({
      kind: "files",
      catalogPath: join(dir, "catalog.db"),
      userPath: join(dir, "user.db"),
    });
    db.close();
    tryRm("I openDb close", dir);
  }
  {
    const dir = tmp("j");
    const db = openDb({
      kind: "files",
      catalogPath: join(dir, "catalog.db"),
      userPath: join(dir, "user.db"),
    });
    db.sqlite.query("SELECT * FROM works").all();
    db.sqlite.run("UPDATE main.works SET status = 'x'");
    db.close();
    tryRm("J openDb query close", dir);
  }
  {
    const dir = tmp("k");
    const db = openDb({
      kind: "files",
      catalogPath: join(dir, "catalog.db"),
      userPath: join(dir, "user.db"),
    });
    db.close();
    const files = [
      "catalog.db",
      "catalog.db-wal",
      "catalog.db-shm",
      "user.db",
      "user.db-wal",
      "user.db-shm",
    ];
    console.log(
      `PROBE K files after close: ${files.filter((f) => existsSync(join(dir, f))).join(",")}`,
    );
    for (const f of files) {
      try {
        rmSync(join(dir, f));
        console.log(`PROBE K rm ${f} OK`);
      } catch (error) {
        console.log(`PROBE K rm ${f} FAIL ${(error as { code?: string }).code}`);
      }
    }
    tryRm("K dir after files", dir);
  }
});

test("sharp probe", async () => {
  const make = async (path: string, color: string) =>
    sharp({ create: { width: 64, height: 64, channels: 3, background: color } })
      .jpeg()
      .toFile(path);

  const attempt = async (label: string, dir: string, path: string) => {
    try {
      await make(path, "#00f");
      console.log(`PROBE ${label}: overwrite OK`);
    } catch (error) {
      console.log(`PROBE ${label}: overwrite FAIL ${String(error).slice(0, 120)}`);
    }
    try {
      rmSync(path);
      console.log(`PROBE ${label}: delete OK`);
    } catch (error) {
      console.log(`PROBE ${label}: delete FAIL ${(error as { code?: string }).code}`);
    }
    tryRm(`${label} dir`, dir);
  };

  // S1: default, path input, toFile
  {
    const dir = tmp("s1");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    await sharp(src).resize(32).jpeg().toFile(join(dir, "thumb.jpg"));
    await attempt("S1 default path->toFile", dir, src);
  }
  // S2: default, path input, metadata only
  {
    const dir = tmp("s2");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    await sharp(src).metadata();
    await attempt("S2 default metadata", dir, src);
  }
  // S3: sharp.cache(false)
  {
    sharp.cache(false);
    const dir = tmp("s3");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    await sharp(src).resize(32).jpeg().toFile(join(dir, "thumb.jpg"));
    await attempt("S3 cache(false) path->toFile", dir, src);
    sharp.cache(true);
  }
  // S4: buffer input
  {
    const dir = tmp("s4");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    await sharp(readFileSync(src)).resize(32).jpeg().toFile(join(dir, "thumb.jpg"));
    await attempt("S4 buffer->toFile", dir, src);
  }
  // S5: path input, toBuffer
  {
    const dir = tmp("s5");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    const buf = await sharp(src).resize(32).jpeg().toBuffer();
    writeFileSync(join(dir, "thumb.jpg"), buf);
    await attempt("S5 default path->toBuffer", dir, src);
  }
  // S6: default, path input, metadata only, overwrite via fs write
  {
    const dir = tmp("s6");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    await sharp(src).resize(32).jpeg().toFile(join(dir, "thumb.jpg"));
    try {
      writeFileSync(src, readFileSync(src));
      console.log("PROBE S6 fs write over sharp-read file: OK");
    } catch (error) {
      console.log(`PROBE S6 fs write FAIL ${(error as { code?: string }).code}`);
    }
    tryRm("S6 dir", dir);
  }
  // S7: sharp.cache({files:0})
  {
    sharp.cache({ files: 0 });
    const dir = tmp("s7");
    const src = join(dir, "cover.jpg");
    await make(src, "#f00");
    await sharp(src).resize(32).jpeg().toFile(join(dir, "thumb.jpg"));
    await attempt("S7 cache files0 path->toFile", dir, src);
    sharp.cache(true);
  }
});

test("drizzle probe", async () => {
  const { drizzle } = await import("drizzle-orm/bun-sqlite");
  const catalogSchema = await import("../src/adapters/real/catalogSchema.ts");
  const open = (name: string) => {
    const dir = tmp(name);
    const db = openDb({
      kind: "files",
      catalogPath: join(dir, "catalog.db"),
      userPath: join(dir, "user.db"),
    });
    return { dir, db };
  };
  // L: openDb + drizzle query, close
  {
    const { dir, db } = open("l");
    db.catalog.select().from(catalogSchema.works).all();
    db.close();
    tryRm("L openDb drizzle select close", dir);
  }
  // L2: openDb + drizzle query, gc before close
  {
    const { dir, db } = open("l2");
    db.catalog.select().from(catalogSchema.works).all();
    Bun.gc(true);
    db.close();
    tryRm("L2 openDb drizzle select gc close", dir);
  }
  // L3: openDb + drizzle query, close, then gc
  {
    const { dir, db } = open("l3");
    db.catalog.select().from(catalogSchema.works).all();
    db.close();
    Bun.gc(true);
    await new Promise((r) => setTimeout(r, 200));
    tryRm("L3 openDb drizzle select close gc", dir);
  }
  // N: prepare no finalize, close(true)
  {
    const dir = tmp("n");
    const db = new Database(join(dir, "n.db"), { create: true });
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t(x)");
    db.prepare("SELECT * FROM t").all();
    let threw = "";
    try {
      db.close(true);
    } catch (error) {
      threw = String(error);
    }
    console.log(`PROBE N close(true) threw: ${threw}`);
    tryRm("N WAL prepare.all nofinalize close(true)", dir);
  }
  // V2: weakref tracking
  {
    const dir = tmp("v2");
    const sqlite = new Database(join(dir, "v2.db"), { create: true });
    sqlite.exec("PRAGMA journal_mode = WAL");
    sqlite.exec("CREATE TABLE works(id text)");
    const live = new Set<WeakRef<{ finalize(): void }>>();
    const original = sqlite.prepare.bind(sqlite);
    sqlite.prepare = ((sql: string) => {
      const stmt = original(sql);
      live.add(new WeakRef(stmt));
      return stmt;
    }) as typeof sqlite.prepare;
    const d = drizzle(sqlite, { schema: catalogSchema });
    d.select().from(catalogSchema.works).all();
    for (const ref of live) ref.deref()?.finalize();
    sqlite.close();
    tryRm("V2 weakref finalize drizzle close", dir);
  }
});
