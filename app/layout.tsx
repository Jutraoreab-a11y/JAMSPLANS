import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FAMAL",
  description: "FAMAL : mails, business, outils et progrès, une seule entrée.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#07090d",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <head>
        {/* Safari : icône des onglets épinglés (sinon une simple lettre) */}
        <link rel="mask-icon" href="/icone-epinglee.svg" color="#0f9f94" />
      </head>
      <body>{children}</body>
    </html>
  );
}
