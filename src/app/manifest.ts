import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { resolvePublicCompany } from "@/server/tenant";

/**
 * Manifesto do aplicativo instalável (PWA), com nome e cor da empresa do endereço acessado
 * (domínio próprio ou subdomínio). Os ícones são os da plataforma até a empresa enviar ícones quadrados.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const company = await resolvePublicCompany((await headers()).get("host")).catch(() => null);
  const name = company?.branding?.displayName ?? company?.name ?? "Nexo Academy";
  return {
    id: "/",
    name,
    short_name: name.length > 12 ? name.split(/\s+/)[0].slice(0, 12) : name,
    description: "Cursos, mentorias, certificados e treinamentos obrigatórios.",
    start_url: "/painel",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FBF8F5",
    theme_color: company?.branding?.primaryColor ?? "#E0600A",
    lang: "pt-BR",
    dir: "ltr",
    categories: ["education", "productivity"],
    icons: [
      { src: "/brand/nexo-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/nexo-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/nexo-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Meus cursos", url: "/aprender" },
      { name: "Meus certificados", url: "/certificados" },
      { name: "Treinamentos obrigatórios", url: "/meus-treinamentos" },
    ],
  };
}
