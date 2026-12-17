import type { Metadata } from "next";
import {
  Be_Vietnam_Pro,
  Cormorant_Garamond,
  EB_Garamond,
} from "next/font/google";
import "./globals.css";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const ebGaramond = EB_Garamond({
  variable: "--font-eb-garamond",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  display: "swap",
});

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500"],
  display: "swap",
});

const TITLE = "Timber · Mộc Bản — Chùa Một Cột 3D";
const DESCRIPTION =
  "Chùa Một Cột kể lại bằng không gian 3D có trích dẫn nguồn — một khung CAD, hai hoàn thiện: Mộc bản & Hoàn thiện di sản.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://timber-pink.vercel.app",
  ),
  title: TITLE,
  description: DESCRIPTION,
  icons: {
    icon: "/icon.svg",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    siteName: "Timber · Mộc Bản",
    locale: "vi_VN",
    type: "website",
    images: [
      {
        url: "/og-timber.png",
        width: 1200,
        height: 630,
        alt: "Timber · Mộc Bản — Chùa Một Cột 3D (Mộc bản & Hoàn thiện)",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-timber.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="vi"
      className={`${cormorant.variable} ${ebGaramond.variable} ${beVietnamPro.variable} h-full antialiased`}
    >
      <body className="min-h-full font-text">{children}</body>
    </html>
  );
}
