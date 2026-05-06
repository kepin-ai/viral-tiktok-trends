import type { NextConfig } from "next";
import path from "path";
import { config } from "dotenv";

// Load .env from parent directory (shared with main app)
config({ path: path.join(__dirname, "..", ".env") });

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.tiktokcdn.com" },
      { protocol: "https", hostname: "**.tiktokcdn-us.com" },
      { protocol: "https", hostname: "p16-sign.tiktokcdn-us.com" },
      { protocol: "https", hostname: "**.musical.ly" },
    ],
  },
};

export default nextConfig;
