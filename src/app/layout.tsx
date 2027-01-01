import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/gabarito";
import "@fontsource-variable/sofia-sans-condensed";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "2027 Bingo", template: "%s · 2027 Bingo" },
  description: "Turn 25 goals for 2027 into a bingo card and play it with friends all year.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6ebf3" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1428" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html lang="en" data-theme={theme === "light" || theme === "dark" ? theme : undefined}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
