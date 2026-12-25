import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FAMAL", short_name: "FAMAL", start_url: "/", display: "standalone", lang: "fr",
    background_color: "#07090d", theme_color: "#07090d",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
