// 集中モードを開いている間に作品の選択が1件に決まって層が閉じたとき、戻ると何が出るか（ADR-0031・ADR-0045）。
import { act, render } from "@testing-library/react";
import { createElement } from "react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appRouteCodec } from "../../src/entities/navigation/model/appRoute";
import {
  appRouteStore,
  layerAtom,
  openFocusModeAtom,
} from "../../src/entities/navigation/model/appRouteStore";
import { selectLibraryWorksAtom } from "../../src/entities/library/model/navigationActions";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { singleWorkSelection } from "../../src/entities/library/workSelection";
import { useRouteHistorySync } from "../../src/shared/model/useRouteHistorySync";

const initialUrl = `${window.location.pathname}${window.location.search}`;
const LIST_URL = "/library/all";

function currentUrl(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function setup() {
  history.replaceState(null, "", LIST_URL);
  const store = createStore();
  function Sync() {
    useRouteHistorySync(appRouteStore, appRouteCodec);
    return null;
  }
  render(createElement(Provider, { store }, createElement(Sync)));
  return store;
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  history.replaceState(null, "", initialUrl);
});

describe("集中モードの間に決まった作品の選択と、戻る", () => {
  it("層を開いたエントリーを置き換えるので、履歴は積まれず、戻ると層を開く前の一覧に戻る", () => {
    const store = setup();
    const listState = history.state;
    const pushState = vi.spyOn(history, "pushState");
    const replaceState = vi.spyOn(history, "replaceState");

    act(() => store.set(openFocusModeAtom));
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(history.state.__mimimilliRouteEntry.layer).toEqual({ kind: "focus" });

    act(() => store.set(selectLibraryWorksAtom, singleWorkSelection("work-1")));

    // 選択で層が閉じても、積むのは集中モードを開いた1件だけ。層のエントリーは、選択後の状態に置き換わる
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalled();
    expect(currentUrl()).toContain("work=work-1");
    expect(history.state.__mimimilliRouteEntry.layer).toBeNull();

    // 戻ると、その下のエントリー（層を開く前の一覧）が復元される。集中モードは開き直さない
    act(() => {
      history.replaceState(listState, "", LIST_URL);
      window.dispatchEvent(new PopStateEvent("popstate", { state: listState }));
    });
    expect(store.get(layerAtom)).toBeNull();
    expect(store.get(libraryRouteAtom).selectedWorkId).toBeNull();
    expect(currentUrl()).toBe(LIST_URL);
  });
});
