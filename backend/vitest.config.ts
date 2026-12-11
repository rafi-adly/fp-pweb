import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Jalankan berkas uji secara berurutan agar pembersihan tabel pada DB test bersama tidak saling bertabrakan.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
