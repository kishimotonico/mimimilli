import { useAtomValue } from "jotai";
import { layerAtom } from "../../entities/navigation/model/appRouteStore";
import { playerDockBarVisibleAtom } from "../../features/player/model/playerPresentationAtoms";
import ToastHost from "../../shared/ui/Toast";

// アプリで唯一のトーストの描画場所（design-system.md「トースト」）。
export default function GlobalToast() {
  // 再生バーが見えているときだけ上へ避ける。集中モードの間はバーが下に隠れるので避けない
  const dockBarVisible = useAtomValue(playerDockBarVisibleAtom);
  const layerOpen = useAtomValue(layerAtom) !== null;
  return <ToastHost aboveDock={dockBarVisible && !layerOpen} />;
}
