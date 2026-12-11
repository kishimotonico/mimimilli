import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { usePlaybackLifecycle } from "../../entities/player/model/PlaybackServiceProvider";
import { activeModalAtom } from "../../shared/model/activeModalAtom";
import { navigateAtom } from "../../entities/navigation/model/appRouteStore";
import { createInitialAppRoute } from "../../entities/navigation/model/appRoute";
import { RESET } from "jotai/utils";
import { clearScanCandidateLocalState } from "../../entities/scan/model/atoms";
import { scanEntrySeenAtom } from "../../features/scan/model/scanEntrySeen";
import { pendingProjectionsAtom } from "../../features/files/model/filesWorkActionState";
import { scanJobStoreAtom } from "../../entities/scan/model/scanJobStore";
import {
  createRootReconfigurationController,
  type RootReconfigurationController,
} from "./rootReconfigurationController";

export function useRootReconfigurationController(): RootReconfigurationController {
  const queryClient = useQueryClient();
  const store = useStore();
  const playback = usePlaybackLifecycle();

  return useMemo(
    () =>
      createRootReconfigurationController({
        queryClient,
        resetPlayback: playback.reset,
        closeActiveModal: () => store.set(activeModalAtom, null),
        scanJob: store.get(scanJobStoreAtom),
        navigateToDefaultRoute: () =>
          store.set(navigateAtom, createInitialAppRoute(), { replace: true }),
        clearScanCandidateLocalState: () => {
          clearScanCandidateLocalState(store);
          store.set(scanEntrySeenAtom, RESET);
        },
        clearFilesPendingProjections: () => store.set(pendingProjectionsAtom, new Map()),
      }),
    [queryClient, store, playback],
  );
}
