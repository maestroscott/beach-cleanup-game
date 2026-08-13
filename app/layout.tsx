import type { Metadata } from "next";
import { Geist, Geist_Mono, Luckiest_Guy } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const beachFont = Luckiest_Guy({
  variable: "--font-beach",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Rockaway Beach Take-5 · Beach Cleanup Game",
  description: "Steer a volunteer around Rockaway Beach, swim for floating trash, and learn how Take-5 keeps our beaches clean. A game from Girl Scout Troop 4434.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${beachFont.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
