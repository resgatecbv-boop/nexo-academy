import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "@/lib/ip";
import { checkConfig } from "@/lib/config-check";
import { GET as androidLinks } from "@/app/api/app-links/android/route";
import { GET as iosLinks } from "@/app/api/app-links/ios/route";

afterEach(() => { vi.unstubAllEnvs(); });

describe("preparação para produção", () => {
  it("lê o IP real a partir da direita do X-Forwarded-For", () => {
    const h = new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" });
    expect(clientIp(h)).toBe("203.0.113.9");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    expect(clientIp(h)).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIp(new Headers())).toBeNull();
  });

  it("aponta erros de configuração sem expor segredos", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "http://exemplo.com.br");
    vi.stubEnv("APP_ENCRYPTION_KEY", "curta");
    const checks = await checkConfig({ db: async () => { throw new Error("fora"); } });
    const lvl = (item: string) => checks.find((c) => c.item === item)?.level;
    expect(lvl("APP_URL")).toBe("erro");
    expect(lvl("APP_ENCRYPTION_KEY")).toBe("erro");
    expect(lvl("Conexão")).toBe("erro");
    expect(JSON.stringify(checks)).not.toContain("curta");
  });

  it("só publica os vínculos de aplicativo quando configurados", async () => {
    vi.stubEnv("ANDROID_PACKAGE_NAME", "");
    vi.stubEnv("APPLE_TEAM_ID", "");
    vi.stubEnv("IOS_BUNDLE_ID", "");
    expect(androidLinks().status).toBe(404);
    expect(iosLinks().status).toBe(404);
    vi.stubEnv("ANDROID_PACKAGE_NAME", "br.com.exemplo.app");
    vi.stubEnv("ANDROID_SHA256_FINGERPRINTS", Array(32).fill("AB").join(":") + ",invalida");
    const res = androidLinks();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body[0].target.sha256_cert_fingerprints).toHaveLength(1);
  });
});
