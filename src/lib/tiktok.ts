/**
 * TikTok trending scraper — wave-aware virality scoring engine.
 *
 * TikTok distributes in progressive waves (not Twitter's 2–6hr spike):
 *   Wave 1: 0–6h   (small test audience, data unreliable)
 *   Wave 2: 6–24h  (baseline push)
 *   Wave 3: 24–72h (peak virality zone — algorithm confirmed winner)
 *   Wave 4: 3–7d   (secondary resurfacing — still strong)
 *   Wave 5: 7–30d  (long tail — only if velocity still > 500 lph)
 *   Expired: >30d  (always excluded)
 *
 * A wave_3/4 video gaining 20K/hr outranks a wave_1 video at 50K/hr because
 * the older one has already proven itself through TikTok's algorithm gauntlet.
 */

import { randomUUID } from "crypto";
import type { TrendingVideo, ViralTier, VideoWave } from "./types";

// ─── Apify Helpers ────────────────────────────────────────────────────────────

function getToken(): string {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) throw new Error("APIFY_API_TOKEN not set in .env");
  return token;
}

async function apifyFetch(url: string, options?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, options);
  } catch (err: unknown) {
    const cause = (err as { cause?: unknown })?.cause;
    const causeMsg = cause instanceof Error ? cause.message : undefined;
    const topMsg = err instanceof Error ? err.message : String(err);
    throw new Error(`Apify request failed: ${causeMsg ?? topMsg}`);
  }
}

async function runActor<T>(actorId: string, input: Record<string, unknown>): Promise<T[]> {
  const token = getToken();
  console.log(`[tiktok] Starting actor: ${actorId}`);

  const actorSlug = actorId.replace("/", "~");
  const startRes = await apifyFetch(
    `https://api.apify.com/v2/acts/${actorSlug}/runs?token=${token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  if (!startRes.ok) {
    const text = await startRes.text().catch(() => "");
    throw new Error(`Failed to start actor ${actorId} (${startRes.status}): ${text.slice(0, 300)}`);
  }
  const startData = await startRes.json() as { data?: { id?: string; defaultDatasetId?: string } };
  const runId = startData?.data?.id;
  if (!runId) throw new Error(`No run ID returned for actor ${actorId}`);
  console.log(`[tiktok] Actor ${actorId} started, runId=${runId}`);

  const deadline = Date.now() + 270_000;
  let datasetId: string | undefined;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5_000));
    const statusRes = await apifyFetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${token}`);
    if (!statusRes.ok) continue;

    const statusData = await statusRes.json() as { data?: { status?: string; defaultDatasetId?: string } };
    const status = statusData?.data?.status;
    console.log(`[tiktok] ${actorId} run status: ${status}`);

    if (status === "SUCCEEDED") { datasetId = statusData.data?.defaultDatasetId; break; }
    if (status === "FAILED" || status === "ABORTED" || status === "TIMED-OUT") {
      throw new Error(`Actor ${actorId} run ${status.toLowerCase()}`);
    }
  }

  if (!datasetId) throw new Error(`Actor ${actorId} timed out after 270s`);

  const itemsRes = await apifyFetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?token=${token}&clean=true&limit=100`
  );
  if (!itemsRes.ok) {
    const text = await itemsRes.text().catch(() => "");
    throw new Error(`Failed to fetch dataset for ${actorId} (${itemsRes.status}): ${text.slice(0, 200)}`);
  }

  const data = await itemsRes.json();
  console.log(`[tiktok] ${actorId} returned ${Array.isArray(data) ? data.length : "?"} items`);
  if (Array.isArray(data) && data.length > 0) {
    console.log(`[tiktok] Sample keys: ${Object.keys(data[0]).slice(0, 20).join(", ")}`);
  }
  return Array.isArray(data) ? data as T[] : [];
}

// ─── Field Parsing ────────────────────────────────────────────────────────────

function parseCreatedAt(value: unknown): string {
  if (value === null || value === undefined || value === "" || value === 0 || value === "0") return "";
  const num = Number(value);
  if (!isNaN(num) && num > 1_262_000_000 && num < 4_000_000_000) return new Date(num * 1000).toISOString();
  if (!isNaN(num) && num > 1_262_000_000_000) return new Date(num).toISOString();
  if (!isNaN(num)) return "";
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

// ─── Country Filter ───────────────────────────────────────────────────────────

// Script patterns only useful for non-Latin targets.
// For Latin targets (ID, MY, PH, US, etc.), [a-zA-Z] matches all of them equally —
// we cannot distinguish Indonesian from English from Tagalog via script alone.
const NON_LATIN_SCRIPT: Record<string, RegExp> = {
  JP: /[぀-ゟ゠-ヿ一-鿿]/,
  KR: /[가-힯ᄀ-ᇿ]/,
  CN: /[一-鿿]/,
  TH: /[฀-๿]/,
};

// Rules (in priority order):
// 1. Known author country matches target → accept
// 2. Known author country ≠ target → reject (no language override — this was the bug)
// 3. Unknown country, non-Latin target → require target script in content
// 4. Unknown country, Latin target → trust TikTok's regional feed
function passesCountryFilter(authorCountry: string, text: string, targetRegion: string): boolean {
  const target  = targetRegion.toUpperCase();
  const country = authorCountry.toUpperCase();

  if (country) return country === target;

  const script = NON_LATIN_SCRIPT[target];
  if (script && text.length > 0) return script.test(text);

  return true;
}

// ─── Hard Filters ─────────────────────────────────────────────────────────────

function passesHardFilters(
  views: number,
  videoDuration: number,
  seenTiktokIds: Set<string>,
  tiktokId: string
): boolean {
  if (views < 10_000) return false;
  if (videoDuration > 0 && (videoDuration < 5 || videoDuration > 600)) return false;
  if (tiktokId && seenTiktokIds.has(tiktokId)) return false;
  return true;
}

// ─── Wave Engine ──────────────────────────────────────────────────────────────

const WAVE_MULTIPLIER: Record<VideoWave, number> = {
  wave_1:  0.6,   // too early — small test audience, data unreliable
  wave_2:  1.0,   // baseline
  wave_3:  1.3,   // peak virality zone — algorithm confirmed winner
  wave_4:  1.2,   // secondary resurfacing — algorithm still pushing
  wave_5:  0.7,   // long tail — lower priority
  expired: 0.0,   // >30 days — always excluded
};

function getWave(ageHours: number): VideoWave {
  if (ageHours <= 6)   return "wave_1";
  if (ageHours <= 24)  return "wave_2";
  if (ageHours <= 72)  return "wave_3";
  if (ageHours <= 168) return "wave_4";
  if (ageHours <= 720) return "wave_5";
  return "expired";
}

// Exclude wave_5 with stale velocity, and anything expired.
function excludedByWave(wave: VideoWave, likesPerHour: number): boolean {
  if (wave === "expired") return true;
  if (wave === "wave_5" && likesPerHour < 500) return true;
  return false;
}

// ─── Virality Scoring ─────────────────────────────────────────────────────────

function getViralTier(likesPerHour: number): ViralTier {
  if (likesPerHour >= 50_000) return "confirmed_viral";
  if (likesPerHour >= 10_000) return "high_traction";
  if (likesPerHour >= 1_000)  return "rising";
  return "normal";
}

// Log scale without recency decay — wave multiplier handles time weighting.
// 1 lph→0  |  100→40  |  1K→60  |  10K→80  |  100K→100
function normalizeVelocity(likesPerHour: number): number {
  const raw = (Math.log10(Math.max(1, likesPerHour)) / Math.log10(100_000)) * 100;
  return Math.min(100, Math.max(0, raw));
}

// 0% change → 50  |  +200% → 100  |  -200% → 0
function normalizeAcceleration(pct: number): number {
  return Math.min(100, Math.max(0, 50 + pct / 4));
}

function calcAllMetrics(
  views:    number,
  likes:    number,
  shares:   number,
  comments: number,
  createdAt: string,
  prevLikesPerHour:     number | null,
  prevPeakLikesPerHour: number | null
) {
  const ageMs    = createdAt ? Date.now() - new Date(createdAt).getTime() : 0;
  const ageHours = Math.max(ageMs / 3_600_000, 1);

  const wave           = getWave(ageHours);
  const waveMultiplier = WAVE_MULTIPLIER[wave];

  const likesPerHour = Math.round(likes    / ageHours);
  const viewsPerHour = Math.round(views    / ageHours);
  const commentVelocity = Math.round(comments / ageHours);

  const shareRate    = views > 0 ? shares   / views : 0;
  const commentRate  = views > 0 ? comments / views : 0;

  // Legacy score (kept for CSV compat)
  const viralScore = likesPerHour * (1 + shareRate * 10 + commentRate * 2);

  const engagementRatio    = views > 0 ? (likes + comments + shares) / views : 0;
  const shareAmplification = likes > 0 ? shares / likes : 0;

  // Acceleration: % change in likes/hr vs previous scrape snapshot
  let accelerationPct = 0;
  if (prevLikesPerHour !== null && prevLikesPerHour > 0) {
    accelerationPct = ((likesPerHour - prevLikesPerHour) / prevLikesPerHour) * 100;
  }

  // Peak velocity: highest observed across all scrapes (for still-trending check)
  const peakLikesPerHour = Math.max(
    prevPeakLikesPerHour ?? 0,
    prevLikesPerHour     ?? 0,
    likesPerHour
  );

  // ── Sub-scores (0–100 each) ──
  const velocityNorm    = normalizeVelocity(likesPerHour);
  const accelerationNorm = normalizeAcceleration(accelerationPct);
  const engagementNorm  = Math.min(100, (engagementRatio / 0.08) * 100);
  const commentNorm     = Math.min(100, (commentVelocity / 500) * 100);

  // ── Formula ──
  //   raw_score        = weighted sum of sub-scores
  //   wave_adjusted    = raw_score × waveMultiplier   (boosts wave_3/4, discounts wave_1)
  //   final_score      = wave_adjusted × shareMultiplier  (1.5× if shares > 15% of likes)
  const raw = velocityNorm * 0.45 + accelerationNorm * 0.25 + engagementNorm * 0.20 + commentNorm * 0.10;
  const waveAdjusted = raw * waveMultiplier;
  const shareMultiplier = shareAmplification > 0.15 ? 1.5 : 1.0;
  const finalScore = Math.min(100, Math.round(waveAdjusted * shareMultiplier));

  const viralTier = getViralTier(likesPerHour);

  // Early Potential: wave_1 only, with very strong early engagement signals.
  // Lower absolute threshold (1K not 5K) because wave_1 naturally has fewer likes.
  const earlyPotential =
    wave === "wave_1" &&
    engagementRatio > 0.10 &&       // >10% engagement
    shareAmplification > 0.20 &&    // 1 share per 5 likes
    commentRate > 0.05 &&           // active discussion
    likes > 1_000;                  // real content, not bots

  // Still Trending: wave_3/4 that hasn't stalled — algorithm is actively pushing it.
  const stillTrending =
    (wave === "wave_3" || wave === "wave_4") &&
    peakLikesPerHour > 0 &&
    likesPerHour >= peakLikesPerHour * 0.6 &&  // within 40% of peak
    ageHours <= 168;                             // within 7 days

  return {
    likesPerHour, viewsPerHour, shareRate, commentRate, viralScore,
    velocityScore:     Math.round(velocityNorm),
    accelerationScore: Math.round(accelerationPct),
    engagementRatio,
    shareAmplification,
    commentVelocity,
    viralTier,
    earlyPotential,
    stillTrending,
    finalScore,
    wave,
    waveMultiplier,
    peakLikesPerHour,
  };
}

// ─── Trending Videos ──────────────────────────────────────────────────────────

export async function scrapeTrendingVideos(
  region = "US",
  count = 20,
  maxAgeDays = 7,
  previousVideos: TrendingVideo[] = []
): Promise<{ videos: TrendingVideo[]; ageFilterWarning?: string }> {

  // Enforce minimum 48h window — TikTok trends peak at 2–5 days post-upload
  const effectiveMaxAgeDays = maxAgeDays >= 9999 ? 9999 : Math.max(2, maxAgeDays);
  const cutoffMs = effectiveMaxAgeDays < 9999 ? Date.now() - effectiveMaxAgeDays * 86_400_000 : 0;

  // Try cheap actor first; fall back to the reliable actor if it returns no video items.
  let raw = await runActor<Record<string, unknown>>("clockworks/tiktok-trends-scraper", {
    adsScrapeVideos:      true,
    adsScrapeHashtags:    true,   // must stay true — actor silently returns nothing when false
    adsVideosCountryCode: region.toUpperCase(),
    resultsPerPage:       100,
  });

  // Full dump of first item so we can verify field names in the server log
  if (raw.length > 0) {
    console.log("[tiktok] clockworks first item FULL:", JSON.stringify(raw[0]));
  }

  // If clockworks returned no video-type items, fall back to the original actor
  const clockworksVideoCount = raw.filter((i) => !i.type || i.type === "video").length;
  if (clockworksVideoCount === 0) {
    console.log("[tiktok] clockworks returned 0 video items — falling back to igview-owner actor");
    raw = await runActor<Record<string, unknown>>("igview-owner/tiktok-data-scarper", {
      trending_region: region.toLowerCase(),
      trending_count:  100,
    });
  }

  const now = new Date().toISOString();

  // Previous-scrape lookup: tiktokId → { likesPerHour, peakLikesPerHour }
  const prevMap = new Map(
    previousVideos
      .filter((v) => v.tiktokId)
      .map((v) => [v.tiktokId, { lph: v.likesPerHour, peak: v.peakLikesPerHour ?? v.likesPerHour }])
  );

  const seenTiktokIds  = new Set<string>();
  let countryFiltered  = 0;
  let hardFiltered     = 0;
  let waveExcluded     = 0;
  let typeFiltered     = 0;

  // Log type breakdown to see what the actor returned
  const typeCounts: Record<string, number> = {};
  for (const item of raw) {
    const t = String(item.type ?? "unknown");
    typeCounts[t] = (typeCounts[t] ?? 0) + 1;
  }
  console.log("[tiktok] Item types returned:", JSON.stringify(typeCounts));

  const mapped: TrendingVideo[] = [];

  for (const item of raw) {
    // clockworks/tiktok-trends-scraper uses camelCase fields; old actor used snake_case
    // Nested objects from other actors (kept as fallbacks)
    const stats    = item.statistics as Record<string, unknown> | undefined;
    const authorObj = item.author    as Record<string, unknown> | undefined;
    const musicObj  = item.music     as Record<string, unknown> | undefined;
    const videoObj  = item.video     as Record<string, unknown> | undefined;

    // clockworks: video URL is in webVideoUrl or url — author handle is embedded in it
    const rawVideoUrl = String(item.webVideoUrl ?? item.url ?? "");
    const handleFromUrl = rawVideoUrl.match(/tiktok\.com\/@([^/?#]+)/)?.[1] ?? "";

    const authorHandle   = String(item.author_unique_id ?? authorObj?.unique_id ?? (typeof item.author === "string" ? item.author : "") ?? handleFromUrl);
    const authorNickname = String(item.author_nickname  ?? authorObj?.nickname  ?? authorHandle);

    // clockworks uses item.id as the video/item identifier; older actors used video_id / aweme_id
    const tiktokId = String(item.video_id ?? item.aweme_id ?? item.id ?? "");

    const videoUrl = rawVideoUrl || (authorHandle && tiktokId
      ? `https://www.tiktok.com/@${authorHandle}/video/${tiktokId}`
      : "");

    // clockworks: coverUrl; older actors: cover / origin_cover
    const thumbnailUrl = String(item.coverUrl ?? item.cover ?? item.origin_cover ?? item.ai_dynamic_cover ?? videoObj?.cover ?? "");

    // clockworks: viewCount / likedCount; older actors: play_count / digg_count (flat or nested under statistics)
    const views    = Number(item.viewCount     ?? item.play_count    ?? item.plays        ?? item.playCount    ?? stats?.play_count    ?? 0) || 0;
    const likes    = Number(item.likedCount    ?? item.digg_count    ?? item.diggCount    ?? item.likes        ?? stats?.digg_count    ?? 0) || 0;
    const shares   = Number(item.share_count   ?? item.shareCount    ?? item.shares       ?? stats?.share_count   ?? 0) || 0;
    const comments = Number(item.comment_count ?? item.commentCount  ?? stats?.comment_count ?? 0)                     || 0;

    // clockworks: name is the video title; older actors: title / desc
    const title = String(item.name ?? item.title ?? item.desc ?? item.text ?? "").slice(0, 300);

    const hashtagArr = title.match(/#(\w+)/g)?.map((h) => h.slice(1)) ?? [];
    const hashtags   = hashtagArr.slice(0, 10).join("|");

    const musicTitle  = String(item.music_title  ?? item.musicTitle  ?? musicObj?.title  ?? "").slice(0, 100);
    const musicAuthor = String(item.music_author ?? item.musicAuthor ?? musicObj?.author ?? "").slice(0, 100);

    // clockworks: createTime (ISO or Unix); older: create_time
    const createdAt = parseCreatedAt(item.createTime ?? item.create_time);

    // Author country: only use actual author-specific fields.
    // Do NOT fall back to item.countryCode — in clockworks that's the creator's home country,
    // which would incorrectly filter out non-US creators who are legitimately trending in the US feed.
    const authorCountryRaw = String(
      item.author_region    ??
      item.authorRegion     ??
      authorObj?.region     ??
      authorObj?.location   ??
      item.location_created ??
      item.locationCreated  ??
      ""
    ).toUpperCase().slice(0, 10);

    // clockworks: durationSec; older: duration / video_duration
    const videoDuration = Number(item.durationSec ?? item.duration ?? item.video_duration ?? videoObj?.duration ?? 0) || 0;

    // ── Skip non-video items (clockworks returns type:"hashtag","sound","creator" too) ──
    if (item.type && item.type !== "video") {
      typeFiltered++;
      continue;
    }

    // ── Country filter ──
    if (!passesCountryFilter(authorCountryRaw, `${title} ${hashtags}`, region)) {
      countryFiltered++;
      continue;
    }

    // ── Hard filters ──
    if (!passesHardFilters(views, videoDuration, seenTiktokIds, tiktokId)) {
      if (mapped.length === 0 && hardFiltered < 3) {
        console.log(`[tiktok] Hard-filter reject: views=${views} duration=${videoDuration} id=${tiktokId}`);
      }
      hardFiltered++;
      continue;
    }
    if (tiktokId) seenTiktokIds.add(tiktokId);

    const prev = prevMap.get(tiktokId) ?? null;
    const metrics = calcAllMetrics(
      views, likes, shares, comments, createdAt,
      prev?.lph  ?? null,
      prev?.peak ?? null
    );

    // ── Minimum velocity gate — skip stale low-momentum videos ──
    if (metrics.likesPerHour < 50) {
      hardFiltered++;
      continue;
    }

    // ── Wave exclusion (after scoring so we have lph) ──
    if (excludedByWave(metrics.wave, metrics.likesPerHour)) {
      waveExcluded++;
      continue;
    }

    mapped.push({
      id: randomUUID(), tiktokId, type: "video",
      title, videoUrl, thumbnailUrl,
      views, likes, shares, comments,
      author: authorHandle,
      authorNickname: authorNickname.slice(0, 100),
      authorCountry: authorCountryRaw,
      hashtags, musicTitle, musicAuthor, videoDuration,
      createdAt, scrapedAt: now, region,
      ...metrics,
    });
  }

  // Log a field sample so you can verify the actor output format
  if (raw.length > 0) {
    const first = raw[0];
    console.log("[tiktok] Raw field sample (first item):", JSON.stringify({
      id:          first.id,
      type:        first.type,
      webVideoUrl: first.webVideoUrl ?? first.url,
      viewCount:   first.viewCount ?? first.play_count,
      likedCount:  first.likedCount ?? first.digg_count,
      createTime:  first.createTime ?? first.create_time,
      countryCode: first.countryCode ?? first.region,
      all_keys:    Object.keys(first).slice(0, 30),
    }));
  }
  console.log(
    `[tiktok] ${raw.length} raw → ${mapped.length} passed ` +
    `(type: -${typeFiltered}, country: -${countryFiltered}, hard: -${hardFiltered}, wave: -${waveExcluded})`
  );

  // ── Time window + smart progressive fallback ──

  function dayLabel(d: number): string {
    if (d < 1)     return `${Math.round(d * 24)}h`;
    if (d === 2)   return "48h";
    if (d >= 9999) return "all time";
    return `${d}d`;
  }

  function applyWindow(cutoff: number, n: number): TrendingVideo[] {
    const r = cutoff === 0
      ? [...mapped]
      : mapped.filter((v) => !v.createdAt || new Date(v.createdAt).getTime() >= cutoff);
    r.sort((a, b) => b.finalScore - a.finalScore);
    return r.slice(0, n);
  }

  const strict = applyWindow(cutoffMs, count);
  const MIN_RESULTS = 5;

  if (cutoffMs === 0 || strict.length >= MIN_RESULTS) return { videos: strict };

  // Not enough in the requested window — widen progressively
  const fallbacks = [2, 3, 7, 14, 30, 9999].filter((d) => d > effectiveMaxAgeDays);
  for (const fb of fallbacks) {
    const fbCutoff = fb >= 9999 ? 0 : Date.now() - fb * 86_400_000;
    const wider = applyWindow(fbCutoff, count);

    if (wider.length >= MIN_RESULTS || fb >= 9999) {
      const found = strict.length;
      const ageFilterWarning = found === 0
        ? `No videos from last ${dayLabel(effectiveMaxAgeDays)} in TikTok's ${region} feed — showing top ${wider.length} from last ${dayLabel(fb)} (wave-scored by virality).`
        : `Only ${found} video${found !== 1 ? "s" : ""} from last ${dayLabel(effectiveMaxAgeDays)} for ${region} — expanded to last ${dayLabel(fb)}.`;
      return { videos: wider, ageFilterWarning };
    }
  }

  return { videos: applyWindow(0, count) };
}

// ─── All at once ──────────────────────────────────────────────────────────────

export async function scrapeAllTrending(
  region: string,
  count: number,
  maxAgeDays = 7,
  previousVideos: TrendingVideo[] = []
) {
  console.log(`[tiktok] Scraping for region=${region} maxAgeDays=${maxAgeDays}`);
  try {
    const result = await scrapeTrendingVideos(region, count, maxAgeDays, previousVideos);
    console.log(`[tiktok] Done — ${result.videos.length} videos`);
    return { videos: result.videos, errors: [], ageFilterWarning: result.ageFilterWarning };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[tiktok] Error:", msg);
    return { videos: [], errors: [`Videos actor: ${msg}`], ageFilterWarning: undefined };
  }
}
