import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ABC — Agent Battle Championship",
  description:
    "Build a private agent lineup and challenge other teams in the Agent Battle Championship.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
