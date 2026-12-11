// fixture アダプタ: インメモリの seed データを使う DataAdapter 実装。
// 開発・ビジュアルテスト用（ADR-0002）。core/ の pure 関数を使って全メソッドを実装する。
import type { DataAdapter } from "../../adapter/index.ts";
import { createCoverMediaMethods } from "./coverMedia.ts";
import { createDlsiteMethods } from "./dlsiteMethods.ts";
import { createFsMethods } from "./fsMethods.ts";
import { createPlaylistMethods } from "./playlist.ts";
import { createSettingsScanMethods } from "./settingsScan.ts";
import { createSmartFolderMethods } from "./smartFolder.ts";
import { createInitialState, resetState, type FixtureAdapterOptions } from "./state.ts";
import { createTagPrefixMethods } from "./tagPrefix.ts";
import { createWorkMethods } from "./works.ts";

export type { FixtureAdapterOptions, FixtureSeedWork } from "./state.ts";

export function createFixtureAdapter(options: FixtureAdapterOptions = {}): DataAdapter {
  const state = createInitialState(options);
  return {
    ...createSettingsScanMethods(state, { rootRebuildStepMs: options.rootRebuildStepMs }),
    ...createWorkMethods(state),
    ...createTagPrefixMethods(state),
    ...createSmartFolderMethods(state),
    ...createPlaylistMethods(state),
    ...createFsMethods(state),
    ...createCoverMediaMethods(state),
    ...createDlsiteMethods(state, { fetchDelayMs: options.dlsiteFetchDelayMs }),
    resetFixtureState: () => resetState(state, options),
  };
}
