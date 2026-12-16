import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fake Image Detection — Real atau Fake?",
  description:
    "Demo live model Xception untuk membedakan wajah asli (FFHQ) dan wajah hasil generate StyleGAN. Akurasi test 96,32%.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
