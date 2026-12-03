import { useAtomValue } from "jotai";
import { layerAtom } from "../../entities/navigation/model/appRouteStore";
import { playerDockBarVisibleAtom } from "../../features/player/model/playerPresentationAtoms";
import ToastHost from "../../shared/ui/Toast";

// アプリで唯一のトーストの描画場所（design-system.md「トースト」）。
export default function GlobalToast() {
  // AppShell と同じ条件（層が開いている間は PlayerDock を描画しない）で、再生バーが実際に出ているときだけ上へ避ける
  const dockBarVisible = useAtomValue(playerDockBarVisibleAtom);
  const layerOpen = useAtomValue(layerAtom) !== null;
  return <ToastHost aboveDock={dockBarVisible && !layerOpen} />;
}
