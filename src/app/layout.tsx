import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { THEME_COOKIE } from "@/lib/theme";
import { ServiceWorkerRegister } from "@/components/pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Nexo Academy", template: "%s · Nexo Academy" },
  description: "Plataforma de cursos, mentorias e treinamentos corporativos.",
  applicationName: "Nexo Academy",
  appleWebApp: { capable: true, title: "Nexo Academy", statusBarStyle: "default" },
  icons: { apple: "/brand/nexo-icon-192.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FBF8F5" },
    { media: "(prefers-color-scheme: dark)", color: "#121010" },
  ],
};

// Aplica o tema antes da pintura para evitar "piscar" (sem dados do usuário).
const themeScript = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]+)/);var t=m?m[1]:document.documentElement.dataset.default||'SYSTEM';var d=t==='DARK'||(t==='SYSTEM'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get(THEME_COOKIE)?.value;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="pt-BR" className={theme === "DARK" ? "dark" : undefined} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh font-sans antialiased">{children}<ServiceWorkerRegister /></body>
    </html>
  );
}
