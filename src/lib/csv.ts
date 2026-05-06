import fs from "fs";
import path from "path";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import type { TrendingVideo, TrendingHashtag, TrendingSound, ViralTier, VideoWave } from "./types";

// Vercel's project root is read-only; /tmp is the only writable dir in serverless
const DATA_DIR = process.env.VERCEL
  ? "/tmp/data"
  : path.join(process.cwd(), "data");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readCsv<T>(filename: string): T[] {
  ensureDataDir();
  const filePath = path.join(DATA_DIR, filename);
  if (!fs.existsSync(filePath)) return [];
  const content = fs.readFileSync(filePath, "utf-8").trim();
  if (!content) return [];
  return parse(content, { columns: true, skip_empty_lines: true }) as T[];
}

function writeCsv(filename: string, records: Record<string, unknown>[], columns: string[]) {
  ensureDataDir();
  const filePath = path.join(DATA_DIR, filename);
  if (records.length === 0) {
    fs.writeFileSync(filePath, columns.join(",") + "\n", "utf-8");
    return;
  }
  const csv = stringify(records, { header: true, columns });
  fs.writeFileSync(filePath, csv, "utf-8");
}

// ─── Trending Videos ──────────────────────────────────────────────────────────

const VIDEO_COLUMNS = [
  "id", "tiktokId", "type",
  "title", "videoUrl", "thumbnailUrl",
  "views", "likes", "shares", "comments",
  "author", "authorNickname", "authorCountry",
  "hashtags", "musicTitle", "musicAuthor", "videoDuration",
  "createdAt", "scrapedAt", "region",
  // Legacy metrics
  "likesPerHour", "viewsPerHour", "shareRate", "commentRate", "viralScore",
  // Multi-signal scoring
  "velocityScore", "accelerationScore", "engagementRatio",
  "shareAmplification", "commentVelocity",
  "viralTier", "earlyPotential", "stillTrending", "finalScore",
  // Wave distribution
  "wave", "waveMultiplier", "peakLikesPerHour",
];

export function readTrendingVideos(): TrendingVideo[] {
  return readCsv<Record<string, string>>("trending-videos.csv").map((r) => ({
    id:            r.id            ?? "",
    tiktokId:      r.tiktokId      ?? "",
    type:          "video" as const,
    title:         r.title         ?? "",
    videoUrl:      r.videoUrl      ?? "",
    thumbnailUrl:  r.thumbnailUrl  ?? "",
    views:    parseInt(r.views    ?? "0", 10) || 0,
    likes:    parseInt(r.likes    ?? "0", 10) || 0,
    shares:   parseInt(r.shares   ?? "0", 10) || 0,
    comments: parseInt(r.comments ?? "0", 10) || 0,
    author:         r.author         ?? "",
    authorNickname: r.authorNickname ?? r.author ?? "",
    authorCountry:  r.authorCountry  ?? "",
    hashtags:    r.hashtags    ?? "",
    musicTitle:  r.musicTitle  ?? "",
    musicAuthor: r.musicAuthor ?? "",
    videoDuration: parseInt(r.videoDuration ?? "0", 10) || 0,
    createdAt: r.createdAt ?? "",
    scrapedAt: r.scrapedAt ?? "",
    region:    r.region    ?? "",
    // Legacy metrics
    likesPerHour: parseInt(r.likesPerHour ?? "0", 10) || 0,
    viewsPerHour: parseInt(r.viewsPerHour ?? "0", 10) || 0,
    shareRate:    parseFloat(r.shareRate   ?? "0") || 0,
    commentRate:  parseFloat(r.commentRate ?? "0") || 0,
    viralScore:   parseFloat(r.viralScore  ?? "0") || 0,
    // Multi-signal scoring
    velocityScore:     parseFloat(r.velocityScore     ?? "0") || 0,
    accelerationScore: parseFloat(r.accelerationScore ?? "0") || 0,
    engagementRatio:   parseFloat(r.engagementRatio   ?? "0") || 0,
    shareAmplification: parseFloat(r.shareAmplification ?? "0") || 0,
    commentVelocity:   parseInt(r.commentVelocity ?? "0", 10) || 0,
    viralTier:     (r.viralTier as ViralTier) ?? "normal",
    earlyPotential: r.earlyPotential === "true",
    stillTrending:  r.stillTrending === "true",
    finalScore:    parseFloat(r.finalScore ?? "0") || 0,
    // Wave distribution
    wave:            (r.wave as VideoWave) ?? "wave_1",
    waveMultiplier:  parseFloat(r.waveMultiplier ?? "1") || 1,
    peakLikesPerHour: parseInt(r.peakLikesPerHour ?? "0", 10) || 0,
  }));
}

export function writeTrendingVideos(items: TrendingVideo[]) {
  writeCsv("trending-videos.csv", items as unknown as Record<string, unknown>[], VIDEO_COLUMNS);
}

// ─── Trending Hashtags ────────────────────────────────────────────────────────

const HASHTAG_COLUMNS = [
  "id", "type", "name", "videoCount", "viewCount", "rankChange", "region", "scrapedAt",
];

export function readTrendingHashtags(): TrendingHashtag[] {
  return readCsv<Record<string, string>>("trending-hashtags.csv").map((r) => ({
    id:         r.id   ?? "",
    type:       "hashtag" as const,
    name:       r.name ?? "",
    videoCount: parseInt(r.videoCount ?? "0", 10) || 0,
    viewCount:  parseInt(r.viewCount  ?? "0", 10) || 0,
    rankChange: parseInt(r.rankChange ?? "0", 10) || 0,
    region:    r.region    ?? "",
    scrapedAt: r.scrapedAt ?? "",
  }));
}

export function writeTrendingHashtags(items: TrendingHashtag[]) {
  writeCsv("trending-hashtags.csv", items as unknown as Record<string, unknown>[], HASHTAG_COLUMNS);
}

// ─── Trending Sounds ──────────────────────────────────────────────────────────

const SOUND_COLUMNS = [
  "id", "type", "title", "artist", "rank", "rankChange", "coverUrl", "uses", "region", "scrapedAt",
];

export function readTrendingSounds(): TrendingSound[] {
  return readCsv<Record<string, string>>("trending-sounds.csv").map((r) => ({
    id:         r.id     ?? "",
    type:       "sound" as const,
    title:      r.title  ?? "",
    artist:     r.artist ?? "",
    rank:       parseInt(r.rank       ?? "0", 10) || 0,
    rankChange: parseInt(r.rankChange ?? "0", 10) || 0,
    coverUrl:   r.coverUrl ?? "",
    uses:       parseInt(r.uses ?? "0", 10) || 0,
    region:    r.region    ?? "",
    scrapedAt: r.scrapedAt ?? "",
  }));
}

export function writeTrendingSounds(items: TrendingSound[]) {
  writeCsv("trending-sounds.csv", items as unknown as Record<string, unknown>[], SOUND_COLUMNS);
}
