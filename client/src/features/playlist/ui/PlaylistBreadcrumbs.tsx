import { useAtomValue } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { playlistPageIdAtom } from "../../../entities/playlist/model/navigationActions";
import { playlistsQueryOptions } from "../../../entities/playlist/queryOptions";
import Breadcrumbs from "../../../shared/ui/Breadcrumbs";

/** 「プレイリスト / 名前」。一覧の画面は無いので、どちらも押しても動かない */
export default function PlaylistBreadcrumbs() {
  const playlistId = useAtomValue(playlistPageIdAtom);
  const { data } = useQuery(playlistsQueryOptions);
  const name = data?.find((playlist) => playlist.id === playlistId)?.name ?? "";
  return <Breadcrumbs path={["プレイリスト", name]} onNavigate={() => {}} />;
}
