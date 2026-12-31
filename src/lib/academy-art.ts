/** Artes locais, sem dependência de serviços externos. */
export function academyCover(title: string): string | null {
 const match = title.match(/\bNR\s*[-–—]?\s*0?(\d{1,2})\b/i);
 const nr = match ? Number(match[1]) : 0;
 return [6,10,12,17,18,20,23,33,35].includes(nr) ? "/brand/nr-"+String(nr).padStart(2,"0")+".webp" : null;
}
export const academyBanner = "/brand/banner-academy-sem-logo.webp";
export const academyLogo = "/brand/nexo-logo-branca.webp";
