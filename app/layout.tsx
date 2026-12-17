import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Half Heard",
  description: "Hear your lesson the way a beginner does.",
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
