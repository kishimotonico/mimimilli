import { useAtom, useAtomValue } from "jotai";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import Slider from "../../../shared/ui/Slider";
import { libraryViewModeAtom } from "../model/atoms";
import {
  workGridLayoutModeAtom,
  workTileSizeAtom,
} from "../../../widgets/work-list/model/workGridAtoms";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import { useLibraryViewSelect } from "../../../entities/library/model/libraryNavigationHooks";
import { clampTileSize, MAX_TILE_SIZE, MIN_TILE_SIZE } from "../../../shared/lib/gridSizing";

const selectIsWorksView = (state: LibraryViewState): boolean =>
  state.foldersStatus === "ready" && state.view.kind === "works";

export default function LibraryGridControls() {
  const viewMode = useAtomValue(libraryViewModeAtom);
  const isWorksView = useLibraryViewSelect(selectIsWorksView);
  const [gridLayoutMode, setGridLayoutMode] = useAtom(workGridLayoutModeAtom);
  const [tileSize, setTileSize] = useAtom(workTileSizeAtom);
  // 作品グリッド・値グリッドのどちらかが実際に描画されているか。list/grid の決定は
  // libraryViewModeAtom のみに依存する（ADR-0012 §3・§5）。
  // タイルサイズは両方が共有するが、敷き詰め形式（1:1/縦横比）は作品グリッド専用
  // （値グリッドのコラージュは常に正方形で、この設定を読まない）。
  const showGrid = viewMode === "grid";
  const isWorksGrid = isWorksView && showGrid;
  const safeTileSize = clampTileSize(tileSize);

  return (
    <div className={`mle-grid-controls ${showGrid ? "is-visible" : ""}`} aria-hidden={!showGrid}>
      <div className="mle-grid-controls__inner">
        <div className="inline-flex items-center gap-[1px] rounded-2 bg-paper-2 p-[2px]">
          <IconButton
            size="sm"
            icon={I.ratio11}
            label="カバーを1対1に切り抜き、等幅で並べる"
            tooltip="正方形で並べる"
            active={gridLayoutMode === "square"}
            onClick={() => setGridLayoutMode("square")}
            disabled={!isWorksGrid}
          />
          <IconButton
            size="sm"
            icon={I.gridJustified}
            label="カバーの縦横比を保ち、行の右端を揃えて並べる"
            tooltip="縦横比を保って並べる"
            active={gridLayoutMode === "justified"}
            onClick={() => setGridLayoutMode("justified")}
            disabled={!isWorksGrid}
          />
        </div>

        <div className="mll-grid-size">
          <span>サイズ</span>
          <Slider
            className="mll-grid-size__slider"
            min={MIN_TILE_SIZE}
            max={MAX_TILE_SIZE}
            step={8}
            largeStep={40}
            value={safeTileSize}
            disabled={!showGrid}
            label="グリッドのサイズ"
            onValueChange={setTileSize}
          />
          <output>{safeTileSize}px</output>
        </div>
      </div>
    </div>
  );
}
