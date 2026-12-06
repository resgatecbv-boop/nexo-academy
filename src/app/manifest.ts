import type { MetadataRoute } from "next";

/** Manifesto básico; o PWA completo (offline, instalação) é tratado na Etapa 10. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nexo Academy",
    short_name: "Nexo",
    start_url: "/painel",
    display: "standalone",
    background_color: "#FBF8F5",
    theme_color: "#E0600A",
    lang: "pt-BR",
    icons: [
      { src: "/brand/nexo-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/nexo-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
