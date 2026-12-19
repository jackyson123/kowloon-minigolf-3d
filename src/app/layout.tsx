import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "九龍天台・霓虹高爾夫 3D · Kowloon Rooftop Mini-Golf 3D",
  description:
    "黃昏九龍天台 3D 迷你高爾夫：九個港式天台球洞——冷氣機反彈牆、跨樓木橋、斜渠加速帶、旋轉抽氣扇、水塔浮島全家福。一拖即打，實時預測彈道。A cel-shaded 3D rooftop mini-golf across nine Hong Kong rooftop holes at dusk, built with Next.js, Three.js and a custom deterministic physics engine.",
  applicationName: "Kowloon Rooftop Mini-Golf 3D",
  metadataBase: new URL("https://kowloon-minigolf-3d.vercel.app"),
  authors: [{ name: "Jacky", url: "https://github.com/jackyson123" }],
  keywords: [
    "九龍",
    "Kowloon",
    "香港",
    "Hong Kong",
    "迷你高爾夫",
    "mini-golf",
    "minigolf",
    "3D game",
    "Three.js",
    "Next.js",
    "霓虹",
    "neon",
    "天台",
    "rooftop",
    "網頁遊戲",
  ],
  openGraph: {
    title: "九龍天台・霓虹高爾夫 3D · Kowloon Rooftop Mini-Golf 3D",
    description: "黃昏九龍天台，九洞霓虹高爾夫。一拖即打，實時預測彈道。",
    type: "website",
    locale: "zh_HK",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "九龍天台・霓虹高爾夫 3D",
    description: "黃昏九龍天台，九洞霓虹高爾夫。一拖即打，實時預測彈道。",
    images: ["/og.png"],
  },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#140f2e",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-HK">
      <body>{children}</body>
    </html>
  );
}
