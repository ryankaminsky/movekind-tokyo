import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MoveKind Tokyo",
  description: "Compare moving, selling, giving away, and disposing of furniture in Tokyo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
