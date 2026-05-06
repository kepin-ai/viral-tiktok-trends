"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TrendingUp,
  RefreshCw,
  Loader2,
  Play,
  Heart,
  Share2,
  MessageCircle,
  Music2,
  Clock,
  ExternalLink,
  Zap,
  Globe,
  Flame,
  Sprout,
  BarChart2,
  ArrowUpRight,
  Waves,
} from "lucide-react";
import type { TrendingVideo, ViralTier, VideoWave } from "@/lib/types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1_000_000)     return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000)         return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K";
  return n.toString();
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function postedAgo(iso: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  const days = Math.floor(ms / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "1d ago";
  if (days < 7)   return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5)  return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

// ─── Region / Country Data ────────────────────────────────────────────────────

const REGIONS = [
  { code: "US", label: "🇺🇸 United States" },
  { code: "GB", label: "🇬🇧 United Kingdom" },
  { code: "AU", label: "🇦🇺 Australia" },
  { code: "SG", label: "🇸🇬 Singapore" },
  { code: "MY", label: "🇲🇾 Malaysia" },
  { code: "PH", label: "🇵🇭 Philippines" },
  { code: "CA", label: "🇨🇦 Canada" },
  { code: "IN", label: "🇮🇳 India" },
  { code: "ID", label: "🇮🇩 Indonesia" },
  { code: "JP", label: "🇯🇵 Japan" },
  { code: "KR", label: "🇰🇷 South Korea" },
  { code: "BR", label: "🇧🇷 Brazil" },
];

const COUNTRY_FLAGS: Record<string, string> = {
  US: "🇺🇸", GB: "🇬🇧", AU: "🇦🇺", CA: "🇨🇦", NZ: "🇳🇿",
  JP: "🇯🇵", KR: "🇰🇷", CN: "🇨🇳", TH: "🇹🇭", SG: "🇸🇬",
  MY: "🇲🇾", PH: "🇵🇭", ID: "🇮🇩", IN: "🇮🇳", BR: "🇧🇷",
  MX: "🇲🇽", DE: "🇩🇪", FR: "🇫🇷", IT: "🇮🇹", ES: "🇪🇸",
  AR: "🇦🇷", CL: "🇨🇱", CO: "🇨🇴", RU: "🇷🇺", TR: "🇹🇷",
  SA: "🇸🇦", AE: "🇦🇪", ZA: "🇿🇦", NG: "🇳🇬", EG: "🇪🇬",
  IE: "🇮🇪", VN: "🇻🇳", TW: "🇹🇼", HK: "🇭🇰",
};

function countryFlag(code: string): string {
  return COUNTRY_FLAGS[code?.toUpperCase()] ?? "🌐";
}

// ─── Wave Badge ───────────────────────────────────────────────────────────────

interface WaveCfg { label: string; bg: string; border: string; text: string; }

const WAVE_CFG: Record<VideoWave, WaveCfg> = {
  wave_1:  { label: "Wave 1", bg: "bg-emerald-500/15", border: "border-emerald-500/30", text: "text-emerald-300" },
  wave_2:  { label: "Wave 2", bg: "bg-cyan-500/15",    border: "border-cyan-500/30",    text: "text-cyan-300"   },
  wave_3:  { label: "Wave 3", bg: "bg-pink-500/15",    border: "border-pink-500/30",    text: "text-pink-300"   },
  wave_4:  { label: "Wave 4", bg: "bg-purple-500/15",  border: "border-purple-500/30",  text: "text-purple-300" },
  wave_5:  { label: "Wave 5", bg: "bg-gray-500/15",    border: "border-gray-500/30",    text: "text-gray-400"   },
  expired: { label: "Expired", bg: "bg-gray-500/10",   border: "border-gray-500/20",    text: "text-gray-500"   },
};

function WaveBadge({ wave }: { wave: VideoWave }) {
  const cfg = WAVE_CFG[wave];
  if (!cfg || wave === "expired") return null;
  return (
    <span className={`inline-flex items-center gap-0.5 ${cfg.bg} border ${cfg.border} rounded-full px-2 py-0.5 text-[10px] font-bold ${cfg.text}`}>
      <Waves className="h-2 w-2" />{cfg.label}
    </span>
  );
}

// ─── Viral Tier Badge ─────────────────────────────────────────────────────────

interface TierCfg { label: string; icon: string; bg: string; border: string; text: string; }

const TIER_CFG: Record<ViralTier | "early_potential" | "still_trending", TierCfg> = {
  confirmed_viral: { label: "Confirmed Viral", icon: "🔴", bg: "bg-red-500/15",     border: "border-red-500/40",     text: "text-red-300"     },
  high_traction:   { label: "High Traction",   icon: "🟠", bg: "bg-orange-500/15",  border: "border-orange-500/40",  text: "text-orange-300"  },
  rising:          { label: "Rising",           icon: "🟡", bg: "bg-yellow-500/15",  border: "border-yellow-500/40",  text: "text-yellow-300"  },
  normal:          { label: "",                 icon: "",   bg: "",                  border: "",                      text: ""                 },
  early_potential: { label: "Early Potential",  icon: "🌱", bg: "bg-emerald-500/15", border: "border-emerald-500/40", text: "text-emerald-300" },
  still_trending:  { label: "Still Trending",   icon: "🌊", bg: "bg-blue-500/15",    border: "border-blue-500/40",    text: "text-blue-300"    },
};

function ViralTierBadge({ tier, earlyPotential, stillTrending }: {
  tier: ViralTier;
  earlyPotential: boolean;
  stillTrending: boolean;
}) {
  const key = earlyPotential ? "early_potential" : stillTrending ? "still_trending" : tier;
  const cfg = TIER_CFG[key];
  if (!cfg.label) return null;
  return (
    <span className={`inline-flex items-center gap-1 ${cfg.bg} border ${cfg.border} rounded-full px-2 py-0.5 text-[10px] font-bold ${cfg.text}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Video Card ───────────────────────────────────────────────────────────────

function VideoCard({ video, rank }: { video: TrendingVideo; rank: number }) {
  const tags = video.hashtags ? video.hashtags.split("|").filter(Boolean) : [];
  const proxyThumb = video.thumbnailUrl
    ? `/api/proxy-image?url=${encodeURIComponent(video.thumbnailUrl)}`
    : null;

  const displayCountry = video.authorCountry || video.region;
  const engPct = (video.engagementRatio * 100).toFixed(1);

  const scoreColor =
    video.finalScore >= 70 ? "from-red-500 to-pink-500" :
    video.finalScore >= 40 ? "from-orange-500 to-yellow-500" :
                             "from-gray-500 to-gray-400";

  return (
    <div className="glass rounded-2xl overflow-hidden flex flex-col group hover:border-white/[0.14] transition-all duration-200">
      {/* Thumbnail */}
      <div className="relative bg-white/[0.03]" style={{ aspectRatio: "9/16" }}>
        {video.videoUrl ? (
          <a
            href={video.videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute inset-0"
            aria-label={`Watch @${video.author} on TikTok`}
          >
            {proxyThumb ? (
              <img
                src={proxyThumb}
                alt={video.title || video.author}
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-muted-foreground/20">
                <Play className="h-10 w-10" />
              </div>
            )}
          </a>
        ) : proxyThumb ? (
          <img
            src={proxyThumb}
            alt={video.title || video.author}
            className="absolute inset-0 w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/20">
            <Play className="h-10 w-10" />
          </div>
        )}

        {/* Rank badge */}
        <div className="absolute top-2 left-2 bg-black/70 backdrop-blur-sm rounded-full w-6 h-6 flex items-center justify-center">
          <span className="text-[10px] font-bold text-white">{rank}</span>
        </div>

        {/* Posted date */}
        {video.createdAt && (
          <div className="absolute top-2 right-2 bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5">
            <span className="text-[9px] text-white/70">{postedAgo(video.createdAt)}</span>
          </div>
        )}

        {/* Views overlay */}
        <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/70 rounded-full px-2 py-0.5 backdrop-blur-sm">
          <Play className="h-2.5 w-2.5 text-white fill-white" />
          <span className="text-[10px] font-bold text-white">{fmt(video.views)}</span>
        </div>

        {/* Open TikTok icon hint on hover */}
        {video.videoUrl && (
          <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/60 rounded-full p-1">
            <ExternalLink className="h-3 w-3 text-white" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-3 flex flex-col gap-2 flex-1">
        {/* Wave + tier badges */}
        <div className="flex flex-wrap items-center gap-1">
          {video.wave && <WaveBadge wave={video.wave} />}
          <ViralTierBadge tier={video.viralTier} earlyPotential={video.earlyPotential} stillTrending={video.stillTrending} />
        </div>

        {/* Author + country flag */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-sm">{countryFlag(displayCountry)}</span>
            <span className="text-sm font-semibold text-foreground truncate">
              {video.author ? `@${video.author}` : video.authorNickname || "—"}
            </span>
          </div>
          {video.videoUrl && (
            <a
              href={video.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-[9px] text-pink-400/70 hover:text-pink-400 flex items-center gap-0.5 transition-colors"
            >
              <ExternalLink className="h-2.5 w-2.5" />TikTok
            </a>
          )}
        </div>

        {/* Velocity + acceleration + share% + SCORE */}
        <div className="flex flex-wrap items-center gap-1.5">
          {video.likesPerHour > 0 && (
            <span className="inline-flex items-center gap-1 bg-pink-500/10 border border-pink-500/25 rounded-full px-2 py-0.5 text-[10px] font-bold text-pink-300">
              <Heart className="h-2.5 w-2.5 fill-pink-400" />{fmt(video.likesPerHour)}/hr
            </span>
          )}
          {video.accelerationScore !== 0 && (
            <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              video.accelerationScore > 0
                ? "bg-emerald-500/10 border border-emerald-500/25 text-emerald-300"
                : "bg-red-500/10 border border-red-500/20 text-red-300"
            }`}>
              <ArrowUpRight className={`h-2.5 w-2.5 ${video.accelerationScore < 0 ? "rotate-90" : ""}`} />
              {video.accelerationScore > 0 ? "+" : ""}{video.accelerationScore}%
            </span>
          )}
          {video.shareRate > 0.005 && (
            <span className="inline-flex items-center gap-1 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 text-[10px] font-bold text-blue-300">
              <Share2 className="h-2 w-2" />{(video.shareRate * 100).toFixed(1)}%
            </span>
          )}
          {/* Prominent final score */}
          {video.finalScore > 0 && (
            <span className={`inline-flex items-center gap-1 bg-gradient-to-r ${scoreColor} rounded-full px-2.5 py-0.5 text-[12px] font-extrabold text-white shadow-sm`}>
              {video.finalScore}<span className="text-[9px] font-semibold opacity-80">/100</span>
            </span>
          )}
        </div>

        {/* Engagement ratio */}
        {video.engagementRatio > 0 && (
          <div className="flex items-center gap-2 text-[10px]">
            <span className={`font-semibold ${
              video.engagementRatio >= 0.08 ? "text-emerald-400" :
              video.engagementRatio >= 0.04 ? "text-yellow-400" :
              video.engagementRatio >= 0.02 ? "text-muted-foreground" :
              "text-muted-foreground/50"
            }`}>
              <BarChart2 className="h-2.5 w-2.5 inline mr-0.5" />{engPct}% eng
            </span>
            {video.viewsPerHour > 0 && (
              <span className="text-muted-foreground">
                <Play className="h-2 w-2 inline mr-0.5" />{fmt(video.viewsPerHour)}/hr
              </span>
            )}
          </div>
        )}

        {/* Stats row */}
        <div className="flex items-center gap-3 text-[11px]">
          <span className="flex items-center gap-1 font-semibold text-foreground">
            <Heart className="h-3 w-3 text-pink-400 fill-pink-400/30" />{fmt(video.likes)}
          </span>
          {video.shares > 0 && (
            <span className="flex items-center gap-1 text-muted-foreground text-[10px]">
              <Share2 className="h-2.5 w-2.5" />{fmt(video.shares)}
            </span>
          )}
          {video.comments > 0 && (
            <span className="flex items-center gap-1 text-muted-foreground text-[10px]">
              <MessageCircle className="h-2.5 w-2.5" />{fmt(video.comments)}
            </span>
          )}
        </div>

        {/* Title */}
        {video.title && (
          <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
            {video.title}
          </p>
        )}

        {/* Music */}
        {video.musicTitle && (
          <div className="flex items-center gap-1 text-[10px] text-purple-400/70 truncate">
            <Music2 className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{video.musicTitle}{video.musicAuthor ? ` · ${video.musicAuthor}` : ""}</span>
          </div>
        )}

        {/* Hashtags */}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.slice(0, 4).map((tag) => (
              <span key={tag} className="text-[9px] bg-white/[0.05] border border-white/[0.07] rounded-full px-2 py-0.5 text-muted-foreground hover:text-pink-400 transition-colors cursor-default">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type SortBy = "finalScore" | "breaking";

interface TrendingData {
  videos: TrendingVideo[];
  lastScrapedAt: string | null;
}

export default function TrendingPage() {
  const [data, setData] = useState<TrendingData | null>(null);
  const [scraping, setScraping] = useState(false);
  const [scrapeStatus, setScrapeStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [actorErrors, setActorErrors] = useState<string[]>([]);
  const [region, setRegion] = useState("US");
  const [maxAgeDays, setMaxAgeDays] = useState(7);
  const [sortBy, setSortBy] = useState<SortBy>("finalScore");
  const [autoInterval, setAutoInterval] = useState<"30m" | "1h" | "2h" | "off">("1h");
  const [elapsed, setElapsed] = useState(0);

  const scrapingRef   = useRef(false);
  const regionRef     = useRef(region);
  const maxAgeDaysRef = useRef(maxAgeDays);
  const autoTimerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollRef       = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef    = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { regionRef.current = region; },       [region]);
  useEffect(() => { maxAgeDaysRef.current = maxAgeDays; }, [maxAgeDays]);

  const loadData = useCallback(() => {
    fetch("/api/trending")
      .then((r) => r.json())
      .then((d: TrendingData) => setData(d))
      .catch(console.error);
  }, []);

  const triggerScrape = useCallback(async (regionOverride?: string) => {
    if (scrapingRef.current) return;
    scrapingRef.current = true;
    setScraping(true);
    setScrapeStatus(null);
    setActorErrors([]);
    setElapsed(0);

    elapsedRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);

    try {
      const res = await fetch("/api/trending/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          region: regionOverride ?? regionRef.current,
          count: 20,
          maxAgeDays: maxAgeDaysRef.current,
        }),
      });

      if (!res.ok) {
        let detail = "";
        try { const j = await res.json() as { error?: string }; detail = j.error ?? ""; }
        catch { detail = await res.text().catch(() => ""); }
        throw new Error(detail || `Server error ${res.status}`);
      }

      if (!res.body) throw new Error("No response body from server");
      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer    = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const event = JSON.parse(line.slice(5).trim());
            if (event.status === "actor_error") {
              setActorErrors((prev) => [...prev, event.message]);
            } else if (event.message) {
              setScrapeStatus({ ok: event.status !== "error", message: event.message });
            }
            if (event.status === "done") loadData();
          } catch { /* ignore malformed lines */ }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setScrapeStatus({ ok: false, message: `Error: ${msg}` });
    } finally {
      scrapingRef.current = false;
      setScraping(false);
      if (elapsedRef.current) clearInterval(elapsedRef.current);
    }
  }, [loadData]);

  useEffect(() => {
    fetch("/api/trending")
      .then((r) => r.json())
      .then((d: TrendingData) => setData(d))
      .catch(console.error);

    pollRef.current = setInterval(loadData, 60_000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (elapsedRef.current) clearInterval(elapsedRef.current);
    };
  }, [loadData]);

  useEffect(() => {
    if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    if (autoInterval === "off") return;
    const minutes = autoInterval === "30m" ? 30 : autoInterval === "1h" ? 60 : 120;
    autoTimerRef.current = setInterval(() => triggerScrape(), minutes * 60_000);
    return () => { if (autoTimerRef.current) clearInterval(autoTimerRef.current); };
  }, [autoInterval, triggerScrape]);

  // Sort + split videos
  const allVideos    = data?.videos ?? [];
  const earlyMovers  = allVideos.filter((v) => v.earlyPotential);
  const stillMoving  = allVideos.filter((v) => !v.earlyPotential && v.stillTrending);
  const main         = allVideos.filter((v) => !v.earlyPotential && !v.stillTrending);

  const sorted = [...main].sort((a, b) =>
    sortBy === "breaking" ? b.likesPerHour - a.likesPerHour : b.finalScore - a.finalScore
  );

  const viralCount = allVideos.filter(
    (v) => v.viralTier === "confirmed_viral" || v.viralTier === "high_traction"
  ).length;

  const regionLabel = REGIONS.find((r) => r.code === region)?.label?.split(" ").slice(1).join(" ") ?? region;

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="sticky top-0 z-50 border-b border-white/[0.06] bg-background/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4 flex-wrap">
          {/* Logo */}
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl tiktok-gradient flex items-center justify-center glow-sm">
              <TrendingUp className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight">TikTok Trends</h1>
              <p className="text-[10px] text-muted-foreground">Wave-aware virality engine</p>
            </div>
          </div>

          <div className="flex-1" />

          {/* Region */}
          <div className="flex items-center gap-2">
            <Globe className="h-3.5 w-3.5 text-muted-foreground" />
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="text-xs bg-white/[0.05] border border-white/[0.08] rounded-xl px-3 py-1.5 text-foreground focus:outline-none focus:border-white/[0.15] cursor-pointer"
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code} className="bg-[#1a1a2e]">{r.label}</option>
              ))}
            </select>
          </div>

          {/* Time window — 48h minimum */}
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-yellow-400" />
            <select
              value={maxAgeDays}
              onChange={(e) => setMaxAgeDays(Number(e.target.value))}
              className="text-xs bg-white/[0.05] border border-white/[0.08] rounded-xl px-3 py-1.5 text-foreground focus:outline-none focus:border-white/[0.15] cursor-pointer"
            >
              <option value={2}    className="bg-[#1a1a2e]">Last 2 days</option>
              <option value={3}    className="bg-[#1a1a2e]">Last 3 days</option>
              <option value={7}    className="bg-[#1a1a2e]">Last 7 days</option>
              <option value={14}   className="bg-[#1a1a2e]">Last 14 days</option>
              <option value={9999} className="bg-[#1a1a2e]">All time</option>
            </select>
          </div>

          {/* Auto interval */}
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <select
              value={autoInterval}
              onChange={(e) => setAutoInterval(e.target.value as typeof autoInterval)}
              className="text-xs bg-white/[0.05] border border-white/[0.08] rounded-xl px-3 py-1.5 text-foreground focus:outline-none focus:border-white/[0.15] cursor-pointer"
            >
              <option value="30m" className="bg-[#1a1a2e]">Every 30m</option>
              <option value="1h"  className="bg-[#1a1a2e]">Every 1h</option>
              <option value="2h"  className="bg-[#1a1a2e]">Every 2h</option>
              <option value="off" className="bg-[#1a1a2e]">Manual only</option>
            </select>
          </div>

          {/* Scrape */}
          <Button
            onClick={() => triggerScrape()}
            disabled={scraping}
            className="h-8 rounded-xl text-xs tiktok-gradient border-0 text-white font-semibold gap-1.5 glow-sm disabled:opacity-60"
          >
            {scraping
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Scraping… {elapsed}s</>
              : <><Zap className="h-3.5 w-3.5" /> Scrape Now</>
            }
          </Button>
        </div>

        {/* Status bar */}
        {(scraping || scrapeStatus || actorErrors.length > 0) && (
          <div className="max-w-7xl mx-auto px-6 pb-3 space-y-1">
            {(scraping || scrapeStatus) && (
              <p className={`text-[11px] flex items-center gap-1.5 ${
                scraping ? "text-muted-foreground"
                : scrapeStatus?.ok ? "text-emerald-400"
                : "text-red-400"
              }`}>
                {scraping
                  ? <><Loader2 className="h-3 w-3 animate-spin text-pink-400 shrink-0" />{scrapeStatus?.message ?? "Connecting to Apify…"}<span className="text-muted-foreground/50 ml-1">{elapsed}s</span></>
                  : scrapeStatus?.ok
                    ? <><span className="text-emerald-400">✓</span>{scrapeStatus.message}</>
                    : <><span className="text-red-400">✗</span>{scrapeStatus?.message}</>
                }
              </p>
            )}
            {actorErrors.map((e, i) => (
              <p key={i} className="text-[10px] text-amber-400/80 font-mono pl-4">{e}</p>
            ))}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">

        {/* Stats bar */}
        {data && allVideos.length > 0 && (
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-bold gradient-text">{allVideos.length}</span>
              <span className="text-muted-foreground">videos</span>
              {viralCount > 0 && (
                <><span className="text-white/20">·</span>
                <span className="font-bold text-red-400">{viralCount}</span>
                <span className="text-muted-foreground">viral</span></>
              )}
              {earlyMovers.length > 0 && (
                <><span className="text-white/20">·</span>
                <span className="font-bold text-emerald-400">{earlyMovers.length}</span>
                <span className="text-muted-foreground">early potential</span></>
              )}
              {stillMoving.length > 0 && (
                <><span className="text-white/20">·</span>
                <span className="font-bold text-blue-400">{stillMoving.length}</span>
                <span className="text-muted-foreground">still trending</span></>
              )}
            </div>
            {data.lastScrapedAt && (
              <span className="text-[11px] text-muted-foreground/50 flex items-center gap-1">
                <RefreshCw className="h-2.5 w-2.5" />{timeAgo(data.lastScrapedAt)}
              </span>
            )}
            <span className="text-[10px] text-muted-foreground/40 italic">
              TikTok trends typically peak 2–5 days after posting
            </span>
          </div>
        )}

        {/* Sort controls */}
        {allVideos.length > 0 && (
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-muted-foreground">Sort by</span>
            {(["finalScore", "breaking"] as SortBy[]).map((s) => (
              <button
                key={s}
                onClick={() => setSortBy(s)}
                className={`text-[11px] px-3 py-1 rounded-full border transition-all ${
                  sortBy === s
                    ? "bg-pink-500/20 border-pink-500/40 text-pink-300 font-semibold"
                    : "border-white/[0.08] text-muted-foreground hover:text-foreground hover:border-white/[0.15]"
                }`}
              >
                {s === "finalScore" ? "🏆 Score" : "⚡ Breaking"}
              </button>
            ))}
          </div>
        )}

        {/* Empty / loading / content */}
        {!data && !scraping ? (
          <div className="glass rounded-2xl p-16 text-center">
            <div className="mx-auto h-16 w-16 rounded-2xl tiktok-gradient flex items-center justify-center mb-5 glow-sm">
              <TrendingUp className="h-8 w-8 text-white" />
            </div>
            <h2 className="text-xl font-bold mb-2">No trending data yet</h2>
            <p className="text-muted-foreground text-sm mb-6">
              Hit Scrape Now to pull what&apos;s going viral on TikTok right now for {regionLabel}.
            </p>
            <Button
              onClick={() => triggerScrape()}
              className="tiktok-gradient border-0 text-white font-semibold gap-2 glow-sm rounded-xl"
            >
              <Zap className="h-4 w-4" /> Scrape Now
            </Button>
          </div>
        ) : scraping && !data ? (
          <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="glass rounded-2xl overflow-hidden">
                <Skeleton className="w-full bg-white/[0.04]" style={{ aspectRatio: "9/16" }} />
                <div className="p-3 space-y-2">
                  <Skeleton className="h-3 w-2/3 bg-white/[0.04] rounded" />
                  <Skeleton className="h-2.5 w-1/2 bg-white/[0.04] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : data ? (
          <div className="space-y-8">

            {/* Early Potential section — wave_1 with exceptional signals */}
            {earlyMovers.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-4">
                  <Sprout className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-bold text-emerald-300">Early Potential</h2>
                  <span className="text-[10px] bg-emerald-500/15 border border-emerald-500/30 rounded-full px-2 py-0.5 text-emerald-400 font-semibold">
                    {earlyMovers.length} wave_1 mover{earlyMovers.length !== 1 ? "s" : ""}
                  </span>
                  <span className="text-[10px] text-muted-foreground/60 ml-1">posted &lt;6hr · exceptional early signals</span>
                </div>
                <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {earlyMovers.map((v, i) => <VideoCard key={v.id} video={v} rank={i + 1} />)}
                </div>
              </section>
            )}

            {/* Still Trending section — wave_3/4 maintaining ≥60% peak velocity */}
            {stillMoving.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-4">
                  <Waves className="h-4 w-4 text-blue-400" />
                  <h2 className="text-sm font-bold text-blue-300">Still Trending</h2>
                  <span className="text-[10px] bg-blue-500/15 border border-blue-500/30 rounded-full px-2 py-0.5 text-blue-400 font-semibold">
                    {stillMoving.length} video{stillMoving.length !== 1 ? "s" : ""}
                  </span>
                  <span className="text-[10px] text-muted-foreground/60 ml-1">wave 3–4 · holding ≥60% of peak velocity</span>
                </div>
                <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {stillMoving.map((v, i) => <VideoCard key={v.id} video={v} rank={i + 1} />)}
                </div>
              </section>
            )}

            {/* Main ranked grid */}
            {sorted.length > 0 ? (
              <section>
                {(earlyMovers.length > 0 || stillMoving.length > 0) && (
                  <div className="flex items-center gap-2 mb-4">
                    <Flame className="h-4 w-4 text-pink-400" />
                    <h2 className="text-sm font-bold text-foreground">
                      {sortBy === "breaking" ? "Breaking — Raw Velocity" : "Top Viral Videos"}
                    </h2>
                    <span className="text-[10px] text-muted-foreground/60">
                      {sorted.length} videos · ranked by {sortBy === "breaking" ? "likes/hr" : "wave-adjusted score"}
                    </span>
                  </div>
                )}
                <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {sorted.map((v, i) => <VideoCard key={v.id} video={v} rank={i + 1} />)}
                </div>
              </section>
            ) : allVideos.length === 0 ? (
              <div className="glass rounded-2xl p-12 text-center">
                <TrendingUp className="mx-auto h-10 w-10 text-muted-foreground/20 mb-3" />
                <p className="text-muted-foreground font-medium">No videos for this time window</p>
                <p className="text-muted-foreground/60 text-sm mt-1">Try a wider time filter or scrape again.</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
