import { isAbsolute, relative, sep } from "node:path";

export interface PathOperations {
  isAbsolute(path: string): boolean;
  relative(from: string, to: string): string;
  sep: string;
}

const nativePathOperations: PathOperations = { isAbsolute, relative, sep };

/**
 * 実ファイルシステムのパスについて、target が base 自身または配下かを判定する。
 * node:path の relative で .. や（Windows の）大文字小文字を解決する。
 * API・DB・fixture の正規化済みの文字列には shared の isWithinRoot を使う。
 */
export function isPathWithin(
  base: string,
  target: string,
  operations: PathOperations = nativePathOperations,
): boolean {
  const rel = operations.relative(base, target);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${operations.sep}`) && !operations.isAbsolute(rel))
  );
}
