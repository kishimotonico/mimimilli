// FilesView: ファイルモード = 物理ファイルシステムのファイラー。
// 表示は「現在開いているフォルダー1階層のみ」。子へ潜ると、その時点のカラムは
// 左の受動スタックへ吸い込まれ（exit アニメ）、子のカラムが右からスライドインする。
// 階層を遡るのはパンくず（アドレスバー）と受動スタックの戻るボタン。再生エンジンは Library と共通・常駐。

import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { useCallback, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useRootFolder } from "../../../entities/settings/useSettingsQuery";
import { useFilesBrowse } from "../model/useFilesBrowse";
import { useFilesPlayingMatcher } from "../model/useFilesPlayingMatcher";
import { useIdentityConflictMap } from "../model/useIdentityConflict";
import { navigationDirectionAtom } from "../../../entities/navigation/model/appRouteStore";
import { buildFolderAudioQueue } from "../model/filePlayback";
import { classifyFile, rootLabel, type FsEntry } from "../model/types";
import { filesPreviewOpenAtom } from "../model/previewLayoutAtoms";
import { usePlaybackService } from "../../../entities/player/model/PlaybackServiceProvider";
import { playFilesRequest } from "../../../entities/player/model/queueRequest";
import { playerIsPlayingOrLoadingAtom } from "../../../entities/player/model/atoms";
import { useMotionVariants } from "../../../shared/ui/useMotionVariants";
import FileColumn from "./FileColumn";
import FilePreview from "./FilePreview";
import StackEdge from "./StackEdge";

interface ColstackBackButtonProps {
  parentName: string;
  depth: number;
  onGoUp: () => void;
}

/** パンくずの「1つ上の階層へ」ボタン。幅方向のcolstack-widthで出入りする。 */
function ColstackBackButton({ parentName, depth, onGoUp }: ColstackBackButtonProps) {
  const { colstackWidth } = useMotionVariants();
  const isPresent = useIsPresent();
  const v = colstackWidth();
  return (
    <WithTooltip content={`1つ上の階層（${parentName}）へ戻る`}>
      <motion.button
        type="button"
        className="mle-colstack"
        onClick={onGoUp}
        inert={!isPresent}
        {...v}
      >
        <StackEdge parentName={parentName} depth={depth} />
      </motion.button>
    </WithTooltip>
  );
}

export default function FilesView() {
  const playback = usePlaybackService();
  const rootFolder = useRootFolder();
  const browse = useFilesBrowse(rootFolder);
  const { nav } = browse;
  const direction = useAtomValue(navigationDirectionAtom);
  // 遷移の向きは表示中のフォルダーが変わった時点のものを保つ（同じカラムで選択を変えても
  // 入場アニメーションをやり直さない）
  const [column, setColumn] = useState({ cwd: nav.cwd, direction });
  if (column.cwd !== nav.cwd) setColumn({ cwd: nav.cwd, direction });
  const isPlaybackActive = useAtomValue(playerIsPlayingOrLoadingAtom);
  const [previewOpen, setPreviewOpen] = useAtom(filesPreviewOpenAtom);
  const matchPlaying = useFilesPlayingMatcher();
  const identityConflictPaths = useIdentityConflictMap();

  const handlePlayFile = useCallback(
    (entry: FsEntry, folderEntries: readonly FsEntry[]) => {
      if (classifyFile(entry) !== "audio") return;
      const { files, startIndex } = buildFolderAudioQueue(folderEntries, entry);
      void playback.enqueue(playFilesRequest(files, startIndex));
    },
    [playback],
  );

  // プレビューが閉じている間に別のエントリを選ぶ／フォルダーへ潜ったときは、
  // 見たい対象があるという意思表示なので自動的に開き直す。
  const { openDir: navOpenDir, selectFile: navSelectFile } = nav;
  const openDir = useCallback(
    (path: Parameters<typeof navOpenDir>[0]) => {
      setPreviewOpen(true);
      navOpenDir(path);
    },
    [navOpenDir, setPreviewOpen],
  );
  const selectFile = useCallback(
    (path: Parameters<typeof navSelectFile>[0]) => {
      setPreviewOpen(true);
      navSelectFile(path);
    },
    [navSelectFile, setPreviewOpen],
  );

  const cwdTitle = nav.relPath.slice(-1)[0] ?? rootLabel(rootFolder);
  const parentName = nav.relPath.slice(-2, -1)[0] ?? rootLabel(rootFolder);

  return (
    <>
      <AnimatePresence initial={false}>
        {browse.hasAncestors && (
          <ColstackBackButton
            key="colstack-back"
            parentName={parentName}
            depth={nav.relPath.length}
            onGoUp={nav.goUp}
          />
        )}
      </AnimatePresence>

      <div className="mle-files-layout" data-preview-open={previewOpen}>
        <div className="mle-filestage">
          <div
            key={nav.cwd}
            data-dir={column.direction}
            className="mle-col mle-filestage__col ml-file-col-enter"
          >
            <FileColumn
              title={cwdTitle}
              entries={browse.entries}
              identityConflictPaths={identityConflictPaths}
              selectedPath={nav.selectedPath}
              matchPlaying={matchPlaying}
              isPlaybackActive={isPlaybackActive}
              onOpenDir={openDir}
              onSelectFile={selectFile}
              onFocusEntry={selectFile}
              onPlayFile={handlePlayFile}
              isLoading={browse.isPending}
              isError={browse.isError}
              notFound={browse.notFound}
              onRetry={browse.refetchCwd}
            />
          </div>
        </div>

        {previewOpen && <FilePreview />}
      </div>
    </>
  );
}
