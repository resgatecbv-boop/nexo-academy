import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5432/nexo_test?schema=public";
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.APP_URL = "http://teste.local";
process.env.REQUIRE_EMAIL_VERIFICATION = "true";
process.env.STORAGE_DIR = "/tmp/nexo-test-storage";
