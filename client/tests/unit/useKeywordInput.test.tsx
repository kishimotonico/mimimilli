import { act, renderHook } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useKeywordInput } from "../../src/entities/library/model/useKeywordInput";
import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";
import type { ReactNode } from "react";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const actions = buildNavActions();
  const state = buildReadyState();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={createStore()}>
      <LibraryNavigationStub state={state} actions={actions}>
        {children}
      </LibraryNavigationStub>
    </Provider>
  );
  return { actions, hook: renderHook(() => useKeywordInput(), { wrapper }) };
}

describe("useKeywordInput", () => {
  it("IME の確定で書いたら、間引きのタイマーでもう一度書かない", () => {
    const { actions, hook } = setup();

    act(() => hook.result.current.onCompositionStart());
    act(() => hook.result.current.onChange("あい"));
    act(() => hook.result.current.onCompositionEnd("あい"));
    act(() => vi.advanceTimersByTime(1000));

    expect(actions.setKeyword).toHaveBeenCalledTimes(1);
  });

  it("打った語は間引いて1回だけ書き、空にするときは即時に書く", () => {
    const { actions, hook } = setup();

    act(() => hook.result.current.onChange("あ"));
    act(() => hook.result.current.onChange("あい"));
    expect(actions.setKeyword).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(250));
    expect(actions.setKeyword).toHaveBeenCalledTimes(1);

    act(() => hook.result.current.onChange(""));
    expect(actions.setKeyword).toHaveBeenCalledTimes(2);
  });
});
