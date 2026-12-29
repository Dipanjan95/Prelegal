import type { Metadata } from "next";
import { Besley, Noto_Sans } from "next/font/google";
import "./globals.css";

const besley = Besley({ variable: "--font-besley", subsets: ["latin"] });

// The PDF uses Noto Sans too, so the preview matches the download.
const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin", "latin-ext", "greek", "cyrillic"],
});

export const metadata: Metadata = {
  title: { default: "Prelegal", template: "%s | Prelegal" },
  description: "Draft common legal agreements.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${besley.variable} ${notoSans.variable}`}>
      <body className="bg-white font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
