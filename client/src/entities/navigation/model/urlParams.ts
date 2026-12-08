// ライブラリ・ファイルの URL のパラメーターの読み書き（ADR-0049）。URLSearchParams は使わない。
// 値は encodeURIComponent で逃がし、読みやすさのために %3A（:）と %2F（/）だけを戻す。
// 読むときは + を空白に読み替えない（+ はタグや語の文字に使われうる）。

export type UrlParam = readonly [key: string, value: string];

function encodeValue(value: string): string {
  return encodeURIComponent(value).replace(/%3A/g, ":").replace(/%2F/g, "/");
}

/** `?` を除いた `k=v&k=v` を組む。値が null のパラメーターは `k` だけ書く */
export function formatSearch(params: readonly (readonly [string, string | null])[]): string {
  return params
    .map(([key, value]) =>
      value === null ? encodeValue(key) : `${encodeValue(key)}=${encodeValue(value)}`,
    )
    .join("&");
}

/** 読めなかった生の断片。呼び出し側が warn に使う */
export interface ParsedSearch {
  params: UrlParam[];
  rejected: string[];
}

/** `?` の後ろ（`?` の有無は問わない）を `&` と最初の `=` で分けて decodeURIComponent で戻す。`=` が無いと値は空文字 */
export function parseSearch(search: string): ParsedSearch {
  const params: UrlParam[] = [];
  const rejected: string[] = [];
  const body = search.startsWith("?") ? search.slice(1) : search;
  for (const piece of body.split("&")) {
    if (piece === "") continue;
    const index = piece.indexOf("=");
    const rawKey = index < 0 ? piece : piece.slice(0, index);
    const rawValue = index < 0 ? "" : piece.slice(index + 1);
    try {
      params.push([decodeURIComponent(rawKey), decodeURIComponent(rawValue)]);
    } catch {
      rejected.push(piece);
    }
  }
  return { params, rejected };
}

export function getParam(params: readonly UrlParam[], key: string): string | null {
  return params.find(([name]) => name === key)?.[1] ?? null;
}

export function getAllParams(params: readonly UrlParam[], key: string): string[] {
  return params.filter(([name]) => name === key).map(([, value]) => value);
}
