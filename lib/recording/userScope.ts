import type { RecordingMeta, RecordingStorage } from "@/lib/recording/types";

export function recordingBelongsTo(meta: RecordingMeta, userId: string): boolean {
  return !meta.userId || meta.userId === userId;
}

/** List this user's recordings and claim older unscoped ones for the signed-in user. */
export async function listUserRecordings(storage: RecordingStorage, userId: string): Promise<RecordingMeta[]> {
  const all = await storage.listMeta();
  const visible: RecordingMeta[] = [];
  for (const meta of all) {
    if (!meta.userId) {
      const claimed = { ...meta, userId };
      await storage.putMeta(claimed);
      visible.push(claimed);
      continue;
    }
    if (meta.userId === userId) visible.push(meta);
  }
  return visible;
}
