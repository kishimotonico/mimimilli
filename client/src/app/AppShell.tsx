// アプリのシェルレイアウト。グリッド構造と各スロットへの配置のみを担当する。
// データ・ロジックは持たず、全て props 経由で受け取る。
//
// 再生UI（transportBar）は画面下張り付きバー / 右下ポップアップのいずれも
// position: fixed のオーバーレイとして自身の見た目を管理するため、
// グリッド行には含めない（PlayerDock 参照）。

import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { playerDockBarVisibleAtom } from "../features/player/model/playerPresentationAtoms";
import { layerAtom } from "../entities/navigation/model/appRouteStore";
import { librarySidebarVisibleAtom } from "../features/library/model/sidebarAtoms";

interface AppShellProps {
  topBar: ReactNode;
  addressBar: ReactNode;
  /** ライブラリ・作品ページの左のサイドバー。出す・隠すは AppShell が決める */
  sidebar: ReactNode;
  body: ReactNode;
  /** どの画面にも重なる層（集中モード）。開いていなければ何も描画しない */
  layer: ReactNode;
  /** 常駐再生UI（PlayerDock。fixed オーバーレイなので自身で表示/非表示を制御する） */
  transportBar: ReactNode;
  /** 設定モーダル等のオーバーレイ */
  overlays?: ReactNode;
}

export default function AppShell({
  topBar,
  addressBar,
  sidebar,
  body,
  layer,
  transportBar,
  overlays,
}: AppShellProps) {
  const dockBarVisible = useAtomValue(playerDockBarVisibleAtom);
  // 層は画面全体を覆うので、その間はシェルと再生バー・ポップアップを操作させない
  const layerOpen = useAtomValue(layerAtom) !== null;
  const sidebarVisible = useAtomValue(librarySidebarVisibleAtom);

  return (
    <div className={`mle-app ${dockBarVisible ? "has-docked-bar" : ""}`}>
      <div className={`mle-frame ${sidebarVisible ? "has-sidebar" : ""}`} inert={layerOpen}>
        {topBar}
        {addressBar}
        {sidebarVisible && sidebar}
        <main className="mle-body">{body}</main>
      </div>
      <div className="contents" inert={layerOpen}>
        {transportBar}
      </div>
      {layer}
      {overlays}
    </div>
  );
}
