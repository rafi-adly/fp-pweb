import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(backendRoot, "..");

const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

if (isTestEnv) {
  // Saat pengujian otomatis (Vitest), wajib memuat backend/.env.test agar tidak pernah menyentuh DB dev/demo.
  dotenv.config({ path: path.join(backendRoot, ".env.test"), override: true });
} else {
  // Prioritaskan backend/.env dan backend/.env.local (mis. Neon branch dev).
  dotenv.config({ path: path.join(backendRoot, ".env") });
  dotenv.config({ path: path.join(backendRoot, ".env.local") });

  // Fallback ke root monorepo hanya jika DATABASE_URL belum terisi di backend/.env(.local),
  // agar variabel branch production di root tidak tercampur dengan branch dev.
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: path.join(repoRoot, ".env") });
    dotenv.config({ path: path.join(repoRoot, ".env.local") });
  }
}
