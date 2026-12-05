import type { Metadata } from "next";
import { Barlow_Condensed, Cormorant_Garamond, Instrument_Sans, Mukta_Malar, Outfit } from "next/font/google";
import { getSettings } from "@/modules/settings/service";
import "./globals.css";

const instrument = Instrument_Sans({ variable: "--font-instrument", subsets: ["latin"] });
const barlow = Barlow_Condensed({ variable: "--font-barlow", subsets: ["latin"], weight: ["600", "700"] });
// Website wordmark: the academy name set as a typographic logo
const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["700", "800"] });
// Logo name: an elegant serif for the beauty-academy wordmark
const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["600", "700"], style: ["normal", "italic"] });
// Storefront text font; covers Latin and Tamil
const mukta = Mukta_Malar({ variable: "--font-mukta", subsets: ["latin", "tamil"], weight: ["400", "500", "700"] });

// Favicon: the one set in Admin → Settings, otherwise the academy emblem in /public
export async function generateMetadata(): Promise<Metadata> {
  const { favicon } = await getSettings();
  return {
    title: { default: "BeautyDesk", template: "%s" },
    icons: favicon
      ? { icon: favicon, apple: favicon }
      : { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icon.svg", type: "image/svg+xml" }], apple: "/apple-icon.png" },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${instrument.variable} ${barlow.variable} ${mukta.variable} ${outfit.variable} ${cormorant.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
