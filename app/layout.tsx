import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
import { FullscreenButton } from "@/components/FullscreenButton";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font" });

export const metadata: Metadata = {
  title: "Openfile: online chess",
  description: "Play chess online with a friend, a stranger or the computer. No account needed.",
  appleWebApp: { capable: true, title: "Openfile", statusBarStyle: "black" },
};

export const viewport: Viewport = { themeColor: "#101a21" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <header className="masthead">
          <Link href="/">Openfile</Link>
          <FullscreenButton />
        </header>
        {children}
      </body>
    </html>
  );
}
