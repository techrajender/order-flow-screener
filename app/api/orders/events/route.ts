import { connection } from "next/server";
import { requireApiUser } from "@/lib/auth/dal";
import { collectOrderStatusEvents } from "@/lib/exchange/liveStatus";

const POLL_MS = 2000;
const encoder = new TextEncoder();

function encodeEvent(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

export async function GET(request: Request) {
  await connection();
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const userId = auth.user.id;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: Uint8Array) => {
        if (request.signal.aborted) return;
        try {
          controller.enqueue(chunk);
        } catch {
          // The client already closed the stream.
        }
      };

      send(encoder.encode(`retry: 3000\n:${" ".repeat(2048)}\n\n`));
      send(encodeEvent("ready", { ok: true }));

      while (!request.signal.aborted) {
        try {
          const events = await collectOrderStatusEvents(userId);
          for (const event of events) send(encodeEvent("status", event));
        } catch (error) {
          send(
            encodeEvent("error", {
              message: error instanceof Error ? error.message : "Could not read live order status",
            })
          );
        }
        send(encodeEvent("heartbeat", { at: Date.now() }));
        await wait(POLL_MS, request.signal);
      }

      try {
        controller.close();
      } catch {
        // The stream is already closed.
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
