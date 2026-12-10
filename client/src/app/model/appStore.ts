import { createStore } from "jotai";

/** Providers の Jotai の store。再生の表示 atom をサービスから書くため、アプリで1つに決める */
export const appStore = createStore();
