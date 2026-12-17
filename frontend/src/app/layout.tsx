import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fake Image Detection — Real atau Fake?",
  description:
    "Model Xception v2 untuk membedakan wajah asli dan wajah hasil generate AI lintas generator. Akurasi test 91,02%.",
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
