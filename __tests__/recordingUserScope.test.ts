import { MemoryRecordingStorage } from "@/lib/recording/storage";
import { listUserRecordings, recordingBelongsTo } from "@/lib/recording/userScope";
import type { RecordingMeta } from "@/lib/recording/types";

function meta(id: string, userId?: string): RecordingMeta {
  return {
    id,
    userId,
    symbol: "BTCUSDT",
    venue: "bybit-futures",
    selectedVenues: ["bybit-futures"],
    marketType: "perpetual",
    timeframe: "1m",
    imbalanceThreshold: 3,
    startedAt: 1,
    endedAt: 2,
    events: 1,
    chunks: 1,
    bytes: 10,
    complete: true,
  };
}

describe("recording user scope", () => {
  it("lists only the signed-in user's recordings", async () => {
    const storage = new MemoryRecordingStorage();
    await storage.putMeta(meta("rec-admin", "usr-admin"));
    await storage.putMeta(meta("rec-other", "usr-other"));
    await storage.putMeta(meta("rec-legacy"));

    const listed = await listUserRecordings(storage, "usr-admin");
    expect(listed.map((row) => row.id).sort()).toEqual(["rec-admin", "rec-legacy"]);
    expect(recordingBelongsTo(meta("rec-other", "usr-other"), "usr-admin")).toBe(false);
    expect((await storage.getMeta("rec-legacy"))?.userId).toBe("usr-admin");
  });
});
