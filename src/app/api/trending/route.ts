import { NextResponse } from "next/server";
import { readTrendingVideos } from "@/lib/csv";

export const runtime = "nodejs";

export async function GET() {
  const videos = readTrendingVideos();

  const lastScrapedAt = videos
    .map((v) => v.scrapedAt)
    .filter(Boolean)
    .sort()
    .at(-1) ?? null;

  return NextResponse.json({ videos, lastScrapedAt });
}
