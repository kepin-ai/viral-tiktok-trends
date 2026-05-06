/**
 * Telegram notifications for TikTok trending digest.
 */

import type { TrendingVideo, TrendingHashtag, TrendingSound } from "./types";

function formatViews(n: number): string {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K";
  return n.toString();
}

function escape(text: string): string {
  return text.replace(/[_*[\]()~`>#+=|{}.!-]/g, "\\$&");
}

async function telegramRequest(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.warn("[telegram] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — skipping");
    return;
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, ...body }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`[telegram] ${method} failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function sendTrendingDigest(
  videos: TrendingVideo[],
  hashtags: TrendingHashtag[],
  sounds: TrendingSound[],
  region: string
): Promise<void> {
  const flagMap: Record<string, string> = {
    US: "🇺🇸", GB: "🇬🇧", AU: "🇦🇺", SG: "🇸🇬", MY: "🇲🇾",
    PH: "🇵🇭", CA: "🇨🇦", IN: "🇮🇳", ID: "🇮🇩", JP: "🇯🇵",
    KR: "🇰🇷", BR: "🇧🇷", MX: "🇲🇽", FR: "🇫🇷", DE: "🇩🇪",
  };
  const flag = flagMap[region] ?? "🌍";
  const time = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

  const lines: string[] = [
    `📈 *TikTok Trending ${flag} ${escape(region)}* · ${time}`,
    "",
  ];

  // Top 5 videos
  if (videos.length > 0) {
    lines.push("🎬 *Top Videos*");
    videos.slice(0, 5).forEach((v, i) => {
      const handle = v.author ? `@${v.author}` : v.authorNickname || "unknown";
      const velocity = v.likesPerHour ? ` · ❤️ ${escape(formatViews(v.likesPerHour))}/hr` : "";
      const stats = `❤️ ${escape(formatViews(v.likes))}  👁 ${escape(formatViews(v.views))}${escape(velocity)}`;
      if (v.videoUrl) {
        lines.push(`${i + 1}\\. [${escape(handle)}](${v.videoUrl}) · ${stats}`);
      } else {
        lines.push(`${i + 1}\\. ${escape(handle)} · ${stats}`);
      }
      if (v.title) lines.push(`   _${escape(v.title.slice(0, 80))}_`);
    });
    lines.push("");
  }

  // Top 10 hashtags
  if (hashtags.length > 0) {
    lines.push("🏷 *Trending Hashtags*");
    hashtags.slice(0, 10).forEach((h, i) => {
      const change =
        h.rankChange > 0 ? ` ▲${h.rankChange}` :
        h.rankChange < 0 ? ` ▼${Math.abs(h.rankChange)}` : "";
      lines.push(
        `${i + 1}\\. \\#${escape(h.name)} · ${escape(formatViews(h.viewCount))} views${escape(change)}`
      );
    });
    lines.push("");
  }

  // Top 5 sounds
  if (sounds.length > 0) {
    lines.push("🎵 *Trending Sounds*");
    sounds.slice(0, 5).forEach((s, i) => {
      const change =
        s.rankChange > 0 ? ` ▲${s.rankChange}` :
        s.rankChange < 0 ? ` ▼${Math.abs(s.rankChange)}` : "";
      lines.push(
        `${i + 1}\\. _${escape(s.title)}_ by ${escape(s.artist)} · Rank \\#${s.rank}${escape(change)}${s.uses ? " · " + escape(formatViews(s.uses)) + " uses" : ""}`
      );
    });
  }

  // Send the digest message
  await telegramRequest("sendMessage", {
    text: lines.join("\n"),
    parse_mode: "MarkdownV2",
    disable_web_page_preview: true,
  });

  // Send top 5 video links so Telegram auto-embeds them
  for (const video of videos.slice(0, 5)) {
    if (video.videoUrl && video.videoUrl.startsWith("http")) {
      const handle = video.author ? `@${video.author}` : video.authorNickname || "unknown";
      const vel = video.likesPerHour ? ` · ❤️ ${formatViews(video.likesPerHour)}/hr` : "";
      await telegramRequest("sendMessage", {
        text: `🎬 ${handle} · ❤️ ${formatViews(video.likes)} · 👁 ${formatViews(video.views)}${vel}\n${video.videoUrl}`,
        disable_web_page_preview: false,
      });
    }
  }
}
