import type { Metadata } from "next";
import "./globals.css";

const PREVIEW_TEXT =
  "Hear your own classroom instruction the way a beginner may hear it.";

export const metadata: Metadata = {
  metadataBase: new URL("https://half-heard.vercel.app"),
  title: "Half Heard",
  description: PREVIEW_TEXT,
  openGraph: {
    title: "Half Heard",
    description: PREVIEW_TEXT,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Half Heard",
    description: PREVIEW_TEXT,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
