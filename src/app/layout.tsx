import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PWAInstaller } from "@/components/PWAInstaller";

export const metadata: Metadata = {
  title: "Manas Hostel Mess Complaint Portal",
  description:
    "Submit and review mess food complaints for Manas Hostel, managed by the Services Managing Committee (SMC).",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Mess Complaints",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#f3eee6",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <link rel="apple-touch-icon" href="/icon-512.png" />
      </head>
      <body>
        {children}
        <PWAInstaller />
      </body>
    </html>
  );
}
