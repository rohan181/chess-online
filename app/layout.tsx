import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
import { FullscreenButton } from "@/components/FullscreenButton";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font" });

export const metadata: Metadata = {
  title: "Openfile: online chess",
  description: "Play chess online with a friend, a stranger or the computer. No account needed.",
};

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
