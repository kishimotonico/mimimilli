// 作品まるごとかトラック1つを指す参照（ADR-0053）。プレイリストの項目・ドラッグで運ぶもの・キューへ入れる項目が同じ形を持つ。
import { z } from "zod";

export const workItemRefSchema = z.strictObject({
  kind: z.literal("work"),
  workId: z.string().min(1),
});
export type WorkItemRef = z.infer<typeof workItemRefSchema>;

/** トラック ID は作品の中で一意なので、variant を持たずにこの組で1つに決まる */
export const trackItemRefSchema = z.strictObject({
  kind: z.literal("track"),
  workId: z.string().min(1),
  trackId: z.string().min(1),
});
export type TrackItemRef = z.infer<typeof trackItemRefSchema>;

export const itemRefSchema = z.discriminatedUnion("kind", [workItemRefSchema, trackItemRefSchema]);
export type ItemRef = z.infer<typeof itemRefSchema>;
