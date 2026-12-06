import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { appModeAtom } from "../../entities/navigation/model/appRouteStore";

/** サイドバーを出しているか。端末ごとに保存し、画面幅では切り替えない（ADR-0041） */
export const sidebarOpenAtom = atomWithStorage<boolean>("mimimilli:librarySidebarOpen", true);

/** ライブラリ・作品ページにいる間だけ、サイドバーを出せる。ファイルは全幅。集中モードは上に重なるだけで、サイドバーの状態は変えない */
const sidebarAvailableAtom = atom((get) => get(appModeAtom) !== "files");

export const sidebarVisibleAtom = atom((get) => get(sidebarAvailableAtom) && get(sidebarOpenAtom));
