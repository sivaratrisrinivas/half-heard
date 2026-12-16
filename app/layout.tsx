import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Half Heard",
  description: "Hear your own instructions the way a beginner hears them.",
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
