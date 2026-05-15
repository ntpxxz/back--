import type { Metadata } from "next";
import "./globals.css";

// Use system fonts to ensure reliable Docker builds without external network calls
const inter = { variable: "--font-inter" };

export const viewport = {
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  title: "Backup Monitor Dashboard",
  description: "Professional backup monitoring system",
  icons: {
    icon: '/icon.png',
    apple: '/icon.png',
  }
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light" />
      </head>
      <body className="bg-white text-slate-900 transition-colors duration-200">
        {children}
      </body>
    </html>
  );
}
