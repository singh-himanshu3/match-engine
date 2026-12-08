import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { Shell } from "@/components/shell";
import "./globals.css";
import "./product.css";
export const metadata: Metadata = {
  title: "MatchEngine · Search intelligence",
  description: "Private search intelligence workspace",
  icons: { icon: "/mark.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.className}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
