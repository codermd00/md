import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Ads Dashboard", description: "Media buying operations", appleWebApp: { capable: true, title: "Ads", statusBarStyle: "default" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover", themeColor: "#284470" };

const noZoom = `document.addEventListener('gesturestart',function(e){e.preventDefault()});var l=0;document.addEventListener('touchend',function(e){var n=Date.now();if(n-l<350)e.preventDefault();l=n},{passive:false});`;

const themeScript = `try{var t=localStorage.getItem('theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: noZoom }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
