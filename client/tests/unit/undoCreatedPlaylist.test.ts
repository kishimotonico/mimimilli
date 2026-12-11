import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getPlaylist: vi.fn(),
  deletePlaylist: vi.fn(async () => ({})),
  removePlaylistItems: vi.fn(async () => ({ removed: [] })),
}));
vi.mock("../../src/entities/playlist/api", () => api);

import { undoCreatedPlaylist } from "../../src/entities/playlist/model/undoCreate";

const itemsOf = (...ids: string[]) => ({ items: ids.map((id) => ({ id })) });

describe("undoCreatedPlaylist", () => {
  beforeEach(() => vi.clearAllMocks());

  it("作った時点の項目だけなら、プレイリストごと消す", async () => {
    api.getPlaylist.mockResolvedValue(itemsOf("a", "b"));
    await undoCreatedPlaylist("p", ["a", "b"]);
    expect(api.deletePlaylist).toHaveBeenCalledWith("p");
    expect(api.removePlaylistItems).not.toHaveBeenCalled();
  });

  it("別に足された項目があれば、作った時点の項目だけを外して残す", async () => {
    api.getPlaylist.mockResolvedValue(itemsOf("a", "x", "b"));
    await undoCreatedPlaylist("p", ["a", "b"]);
    expect(api.deletePlaylist).not.toHaveBeenCalled();
    expect(api.removePlaylistItems).toHaveBeenCalledWith("p", ["a", "b"]);
  });

  it("作った時点の項目が既に外されていれば、何も外さない", async () => {
    api.getPlaylist.mockResolvedValue(itemsOf("x"));
    await undoCreatedPlaylist("p", ["a"]);
    expect(api.deletePlaylist).not.toHaveBeenCalled();
    expect(api.removePlaylistItems).not.toHaveBeenCalled();
  });
});
