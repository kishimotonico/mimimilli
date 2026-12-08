import "@testing-library/jest-dom";
import { configure } from "@testing-library/react";
import { toaster } from "../../src/shared/ui/toaster";
import { consoleMessage, isRenderPhaseUpdateWarning } from "../helpers/console";

// フルの test の並列負荷で findByRole が 1 秒（既定）を超えることがあるので、待ちの上限は既定より長くする。
configure({ asyncUtilTimeout: 4000 });

// 未モックの fetch はテストを失敗させる。アプリ側が握りつぶしても afterEach で検出する。
const unmockedFetchCalls: string[] = [];

function describeFetchCall(input: RequestInfo | URL, init?: RequestInit): string {
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  const url = input instanceof Request ? input.url : String(input);
  return `${method} ${url}`;
}

/** どのルートにも一致しなかった fetch を失敗として記録し、呼び出し側へは拒否を返す */
export function rejectUnmockedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<never> {
  const call = describeFetchCall(input, init);
  unmockedFetchCalls.push(call);
  return Promise.reject(new Error(`未モックの fetch 呼び出し: ${call}`));
}

const defaultFetch = vi.fn(rejectUnmockedFetch);
global.fetch = defaultFetch;

// 描画中に別コンポーネントの state を更新する警告（購読の通知を描画の外へ逃がし忘れたときなど）は
// コンソールに出るだけで見逃すので、テストを失敗させる。
const renderPhaseUpdateWarnings: string[] = [];
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const message = consoleMessage(args);
  if (isRenderPhaseUpdateWarning(message)) renderPhaseUpdateWarnings.push(message);
  originalConsoleError(...args);
};

afterEach(() => {
  toaster.remove();
  global.fetch = defaultFetch;
  const warnings = renderPhaseUpdateWarnings.splice(0);
  const calls = unmockedFetchCalls.splice(0);
  const problems = [
    ...(warnings.length > 0
      ? [`描画中に別コンポーネントを更新しました:\n${warnings.join("\n")}`]
      : []),
    ...(calls.length > 0
      ? [`未モックの fetch 呼び出しがあります:\n${calls.map((c) => `- ${c}`).join("\n")}`]
      : []),
  ];
  if (problems.length > 0) throw new Error(problems.join("\n"));
});

// happy-dom では Element.scrollTo / scrollIntoView が未定義のため、テスト用にスタブを置く。
if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = function () {};
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function () {};
}

// happy-dom は matchMedia が未実装のため、prefers-reduced-motion 判定用にスタブする。
// change イベントの購読/解除ができるよう addEventListener/removeEventListener を実装する
// （useMotionVariants の内部実装がこの API を使う）。テストからは setMatchMediaReducedMotion で
// マッチ状態を切り替え、change イベントを発火できる。
type MediaQueryChangeListener = (event: MediaQueryListEvent) => void;
const mediaQueryListeners = new Set<MediaQueryChangeListener>();
let reducedMotionMatches = false;

window.matchMedia = vi.fn().mockImplementation((query: string) => {
  const mql = {
    matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotionMatches : false,
    media: query,
    onchange: null,
    addEventListener: (event: string, listener: MediaQueryChangeListener) => {
      if (event === "change") mediaQueryListeners.add(listener);
    },
    removeEventListener: (event: string, listener: MediaQueryChangeListener) => {
      if (event === "change") mediaQueryListeners.delete(listener);
    },
    addListener: (listener: MediaQueryChangeListener) => mediaQueryListeners.add(listener),
    removeListener: (listener: MediaQueryChangeListener) => mediaQueryListeners.delete(listener),
    dispatchEvent: () => true,
  };
  return mql;
});

/** テストから prefers-reduced-motion のマッチ状態を切り替え、登録済み change リスナーへ通知する。 */
export function setMatchMediaReducedMotion(matches: boolean) {
  reducedMotionMatches = matches;
  const event = { matches } as MediaQueryListEvent;
  mediaQueryListeners.forEach((listener) => listener(event));
}

// happy-dom では ResizeObserver が動作しないため、テスト用に動作する mock を提供する。
// observe() 時に保存したコールバックを通じて、テスト側でサイズを手動注入できる。
class MockResizeObserver implements ResizeObserver {
  private cb: ResizeObserverCallback;
  private observed = new Set<Element>();

  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }

  observe(target: Element) {
    this.observed.add(target);
  }

  unobserve(target: Element) {
    this.observed.delete(target);
  }

  disconnect() {
    this.observed.clear();
  }

  /** テストから呼び出してサイズを注入する */
  flush(entries: { target: Element; contentRect: DOMRectReadOnly }[]) {
    this.cb(entries as unknown as ResizeObserverEntry[], this);
  }

  getObserved(): Element[] {
    return Array.from(this.observed);
  }
}

const observers: MockResizeObserver[] = [];

// @tanstack/react-virtual 等が `new ResizeObserver(...)` できるように class として登録する。
class MockResizeObserverGlobal extends MockResizeObserver {
  constructor(cb: ResizeObserverCallback) {
    super(cb);
    observers.push(this);
  }
}

global.ResizeObserver = MockResizeObserverGlobal as unknown as typeof ResizeObserver;

export function getResizeObservers(): MockResizeObserver[] {
  return observers;
}

export function flushAllResizeObservers(
  size: { width: number; height: number } = { width: 800, height: 600 },
) {
  observers.forEach((observer) => {
    for (const target of observer.getObserved()) {
      const rect = new DOMRectReadOnly(0, 0, size.width, size.height);
      observer.flush([{ target, contentRect: rect }]);
    }
  });
}

export function clearResizeObservers() {
  observers.length = 0;
}

// レイアウトが無い環境では仮想グリッドの行が高さ0と計測され、全行が描画されてしまう。
const GRID_ROW_HEIGHT = 207;

function isGridRow(el: HTMLElement) {
  return el.hasAttribute("data-index") && !!el.parentElement?.classList.contains("mll-grid");
}

// コンポーネントテスト用に HTMLElement のレイアウトサイズを偽装する。
// @tanstack/react-virtual の observeElementRect は scrollElement の offsetWidth/Height を読む。
export function mockElementSize(width = 800, height = 600): { restore: () => void } {
  const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const originalOffsetHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetHeight",
  );
  const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  const originalClientHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "clientHeight",
  );
  const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;

  const isScrollTarget = (el: HTMLElement) =>
    el.classList?.contains("mll-grid") ||
    el.classList?.contains("mll-grid-scroll") ||
    el.classList?.contains("mle-col__list") ||
    el.classList?.contains("mll-qlist__body");

  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: function () {
      if (isScrollTarget(this)) return width;
      return originalOffsetWidth?.get?.call(this) ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: function () {
      if (isScrollTarget(this)) return height;
      if (isGridRow(this)) return GRID_ROW_HEIGHT;
      return originalOffsetHeight?.get?.call(this) ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: function () {
      if (isScrollTarget(this)) return width;
      return originalClientWidth?.get?.call(this) ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: function () {
      if (isScrollTarget(this)) return height;
      return originalClientHeight?.get?.call(this) ?? 0;
    },
  });
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (isScrollTarget(this)) return new DOMRectReadOnly(0, 0, width, height);
    return originalGetBoundingClientRect.call(this);
  };

  return {
    restore: () => {
      if (originalOffsetWidth) {
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", originalOffsetWidth);
      } else {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
      }
      if (originalOffsetHeight) {
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", originalOffsetHeight);
      } else {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight;
      }
      if (originalClientWidth) {
        Object.defineProperty(HTMLElement.prototype, "clientWidth", originalClientWidth);
      } else {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
      }
      if (originalClientHeight) {
        Object.defineProperty(HTMLElement.prototype, "clientHeight", originalClientHeight);
      } else {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
      }
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    },
  };
}

// happy-dom は要素の矩形が常に0で、位置決めがアンカーを「見えない」と判断して Ark UI のメニューを visibility:hidden にする。
// テストでは隠さない。
const showPositionersStyle = document.createElement("style");
showPositionersStyle.textContent = "[data-part='positioner'] { visibility: visible !important; }";
document.head.append(showPositionersStyle);
