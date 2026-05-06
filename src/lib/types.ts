export type ViralTier  = "confirmed_viral" | "high_traction" | "rising" | "normal";
export type VideoWave  = "wave_1" | "wave_2" | "wave_3" | "wave_4" | "wave_5" | "expired";

export interface TrendingVideo {
  id: string;            // internal UUID
  tiktokId: string;      // actual TikTok video ID (for dedup + acceleration tracking)
  type: "video";
  title: string;
  videoUrl: string;
  thumbnailUrl: string;
  views: number;
  likes: number;
  shares: number;
  comments: number;
  author: string;           // @handle
  authorNickname: string;   // display name
  authorCountry: string;    // creator profile country code (e.g. "US")
  hashtags: string;         // pipe-separated
  musicTitle: string;
  musicAuthor: string;
  videoDuration: number;    // seconds
  createdAt: string;        // ISO date posted
  scrapedAt: string;
  region: string;           // target scrape region

  // Legacy velocity metrics (kept for compatibility)
  likesPerHour: number;
  viewsPerHour: number;
  shareRate: number;         // shares / views (0–1)
  commentRate: number;       // comments / views (0–1)
  viralScore: number;        // legacy composite

  // Multi-signal scoring
  velocityScore: number;     // 0–100 normalized velocity (with recency decay)
  accelerationScore: number; // raw % change in likes/hr vs prior snapshot (for display as "+X%")
  engagementRatio: number;   // (likes + comments + shares) / views (0–1, display as %)
  shareAmplification: number;// shares / likes (>0.15 triggers 1.5× final score multiplier)
  commentVelocity: number;   // comments per hour
  viralTier: ViralTier;
  earlyPotential: boolean;    // wave_1 with exceptional early signals
  stillTrending: boolean;     // wave_3/4 maintaining ≥60% of peak velocity
  finalScore: number;         // 0–100 wave-adjusted composite score

  // Wave distribution tracking
  wave: VideoWave;
  waveMultiplier: number;     // multiplier applied to raw score
  peakLikesPerHour: number;   // highest observed likes/hr across all scrapes
}

export interface TrendingHashtag {
  id: string;
  type: "hashtag";
  name: string;
  videoCount: number;
  viewCount: number;
  rankChange: number;
  region: string;
  scrapedAt: string;
}

export interface TrendingSound {
  id: string;
  type: "sound";
  title: string;
  artist: string;
  rank: number;
  rankChange: number;
  coverUrl: string;
  uses: number;
  region: string;
  scrapedAt: string;
}
