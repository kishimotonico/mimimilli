// 低レベル HTTP ヘルパー。ドメイン知識を持たず、各 feature / entity の API から利用する。
// 依存方向: shared は最下層。features / entities から import される側で、ここから上位を import しない。
//
// エラーレスポンスは契約v2の apiErrorSchema（{ error: { code, message } }）形式。
// 失敗時はパースしたメッセージを Error に含める。パースできない場合はステータスのみ報告する。

import type { z } from "zod";
import { apiErrorSchema } from "@mimimilli/shared";

export const API_BASE = "/api";

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** 読んだエラー応答の本文。契約のエラー形式に加えて、呼び出し側が固有のフィールドを読むために持つ */
    readonly body?: unknown,
  ) {
    super(message);
  }
}

/** fetch が応答を得られなかった切断・中断。正本はサーバに届いていないか不明。 */
export class ApiTransportError extends Error {
  constructor(
    readonly kind: "unreachable" | "aborted",
    readonly cause?: unknown,
  ) {
    super(kind === "aborted" ? "リクエストが中断されました" : "サーバに接続できませんでした");
  }
}

async function fetchApi(input: string, init?: RequestInit): Promise<Response> {
  try {
    return init === undefined ? await fetch(input) : await fetch(input, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiTransportError("aborted", error);
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiTransportError("aborted", error);
    }
    throw new ApiTransportError("unreachable", error);
  }
}

/** レスポンスがshared契約のスキーマに適合しない場合に投げる。原因（どのエンドポイントの何が不正か）を隠さず伝える */
export class ApiResponseSchemaError extends Error {
  constructor(
    method: string,
    path: string,
    readonly issues: z.core.$ZodIssue[],
  ) {
    super(
      `APIレスポンスが契約と一致しません: ${method} ${path}\n${issues
        .map((issue) => `- ${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("\n")}`,
    );
  }
}

class UnparsedResponseBody {
  constructor(readonly text: string) {}
}

function unparsedBodyMessage(body: unknown): string | null {
  if (body instanceof UnparsedResponseBody) {
    const preview = body.text.length > 200 ? `${body.text.slice(0, 200)}…` : body.text;
    return `応答のJSON解析に失敗しました: ${preview}`;
  }
  return null;
}

async function readResponseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return new UnparsedResponseBody(text);
  }
}

export interface ApiErrorNotification {
  status: number;
  code: string;
}

type ApiErrorListener = (notification: ApiErrorNotification) => void;
const apiErrorListeners = new Set<ApiErrorListener>();

/** ドメイン非依存のAPIエラー購読口。契約形式（{error:{code,message}}）のエラー応答を
 *  受けるたびstatus・codeだけを通知する。TanStack Queryのonerrorを経由しない直接
 *  呼び出し（await getParsed(...)等）でも同じ経路で拾えるよう、throwApiErrorの
 *  内側から呼ぶ。呼び出し側（app層等）がcode別の意味づけを持つ。 */
export function onApiError(listener: ApiErrorListener): () => void {
  apiErrorListeners.add(listener);
  return () => apiErrorListeners.delete(listener);
}

async function throwApiError(method: string, path: string, res: Response): Promise<never> {
  const body = await readResponseBody(res);
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success) {
    const notification = { status: res.status, code: parsed.data.error.code };
    for (const listener of apiErrorListeners) listener(notification);
    throw new ApiRequestError(res.status, parsed.data.error.code, parsed.data.error.message, body);
  }
  const unparsed = unparsedBodyMessage(body);
  throw new Error(
    unparsed
      ? `API error ${res.status}: ${method} ${path} (${unparsed})`
      : `API error ${res.status}: ${method} ${path}`,
  );
}

interface RequestOptions {
  /** React Query の queryFn signal などを渡すと中断を伝播できる */
  signal?: AbortSignal;
}

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function send(
  method: HttpMethod,
  path: string,
  { body, signal }: { body?: unknown; signal?: AbortSignal } = {},
): Promise<Response> {
  const init: RequestInit = {};
  if (method !== "GET") init.method = method;
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  if (signal) init.signal = signal;
  return fetchApi(API_BASE + path, Object.keys(init).length === 0 ? undefined : init);
}

function contractViolation(method: string, path: string, detail: string): Error {
  return new Error(`APIレスポンスが契約と一致しません: ${method} ${path}\n- (status): ${detail}`);
}

/** スキーマで検証した本文を読む。204 は契約違反。allowNoContent のときは null を返す */
async function readParsed<T>(
  method: HttpMethod,
  path: string,
  res: Response,
  schema: z.ZodType<T>,
  allowNoContent: boolean,
): Promise<T | null> {
  if (!res.ok) return throwApiError(method, path, res);
  if (res.status === 204) {
    if (allowNoContent) return null;
    throw contractViolation(method, path, "JSONボディを期待しましたが204でした");
  }
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new ApiResponseSchemaError(method, path, parsed.error.issues);
  return parsed.data;
}

async function expectNoContent(method: HttpMethod, path: string, res: Response): Promise<void> {
  if (!res.ok) return throwApiError(method, path, res);
  if (res.status !== 204) {
    throw contractViolation(method, path, `204を期待しましたが${res.status}でした`);
  }
}

async function requestParsed<T>(
  method: HttpMethod,
  schema: z.ZodType<T>,
  path: string,
  options: RequestOptions & { body?: unknown },
): Promise<T> {
  const res = await send(method, path, options);
  return (await readParsed(method, path, res, schema, false)) as T;
}

async function requestVoid(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<void> {
  await expectNoContent(method, path, await send(method, path, { ...options, body }));
}

/** shared契約のスキーマでレスポンスを検証する GET。検証失敗は握りつぶさず ApiResponseSchemaError を投げる */
export function getParsed<T>(
  schema: z.ZodType<T>,
  path: string,
  options?: RequestOptions,
): Promise<T> {
  return requestParsed("GET", schema, path, { ...options });
}

/** getParsed と同じだが、204 のときボディを読まず null を返す */
export async function getParsedOrNull<T>(
  schema: z.ZodType<T>,
  path: string,
  options?: RequestOptions,
): Promise<T | null> {
  const res = await send("GET", path, { ...options });
  return readParsed("GET", path, res, schema, true);
}

/** shared契約のスキーマでレスポンスを検証する POST */
export function postParsed<T>(
  schema: z.ZodType<T>,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<T> {
  return requestParsed("POST", schema, path, { ...options, body });
}

/** shared契約のスキーマでレスポンスを検証する PUT */
export function putParsed<T>(
  schema: z.ZodType<T>,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<T> {
  return requestParsed("PUT", schema, path, { ...options, body });
}

/** shared契約のスキーマでレスポンスを検証する PATCH */
export function patchParsed<T>(
  schema: z.ZodType<T>,
  path: string,
  body: unknown,
  options?: RequestOptions,
): Promise<T> {
  return requestParsed("PATCH", schema, path, { ...options, body });
}

/** shared契約のスキーマでレスポンスを検証する DELETE */
export function deleteParsed<T>(
  schema: z.ZodType<T>,
  path: string,
  options?: RequestOptions,
): Promise<T> {
  return requestParsed("DELETE", schema, path, { ...options });
}

/** レスポンスボディを持たない POST。成功時のステータスも204であることを検証する */
export function postVoid(path: string, body?: unknown, options?: RequestOptions): Promise<void> {
  return requestVoid("POST", path, body, options);
}

/** レスポンスボディを持たない PUT。成功時のステータスも204であることを検証する */
export function putVoid(path: string, body?: unknown): Promise<void> {
  return requestVoid("PUT", path, body);
}

/** レスポンスボディを持たない DELETE。成功時のステータスも204であることを検証する */
export function deleteVoid(path: string): Promise<void> {
  return requestVoid("DELETE", path);
}
