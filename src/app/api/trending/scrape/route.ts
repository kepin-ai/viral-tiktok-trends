import { NextRequest, NextResponse } from "next/server";
import { readTrendingVideos, writeTrendingVideos } from "@/lib/csv";
import { scrapeAllTrending } from "@/lib/tiktok";
import { sendTrendingDigest } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!process.env.APIFY_API_TOKEN) {
    return NextResponse.json(
      { error: "APIFY_API_TOKEN is not set. Add it to your .env file." },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => ({})) as { region?: string; count?: number; maxAgeDays?: number };
  const region     = (body.region ?? "US").toUpperCase();
  const count      = Math.min(50, Math.max(5, body.count ?? 20));
  const maxAgeDays = Math.max(0, body.maxAgeDays ?? 7);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); }
        catch { /* controller may be closed */ }
      };

      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(": ping\n\n")); } catch { /* ignore */ }
      }, 15_000);

      try {
        send({ status: "scraping", message: `Fetching TikTok trending videos for ${region}…` });

        const previousVideos = readTrendingVideos();
        const { videos, errors, ageFilterWarning } = await scrapeAllTrending(region, count, maxAgeDays, previousVideos);

        for (const err of errors) {
          send({ status: "actor_error", message: `⚠️ ${err}` });
        }
        if (ageFilterWarning) {
          send({ status: "actor_error", message: `ℹ️ ${ageFilterWarning}` });
        }

        if (videos.length === 0) {
          const detail = errors.length
            ? errors.join(" | ")
            : ageFilterWarning ?? "No videos matched the selected time window. Try a wider filter.";
          send({ status: "error", message: detail });
          return;
        }

        send({ status: "saving", message: `Got ${videos.length} videos. Saving…` });
        writeTrendingVideos(videos);

        if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
          send({ status: "notifying", message: "Sending Telegram digest…" });
          try {
            await sendTrendingDigest(videos, [], [], region);
          } catch (err) {
            console.error("[scrape] Telegram error:", err);
          }
        }

        send({
          status: "done",
          message: `Done! ${videos.length} videos scraped`,
          videoCount: videos.length,
          scrapedAt: new Date().toISOString(),
        });

      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[scrape] ERROR:", msg);
        send({ status: "error", message: msg });
      } finally {
        clearInterval(heartbeat);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}
