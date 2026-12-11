import { z } from "zod";
import { emptyToUndefined } from "../../lib/validation";

export const categoryListSchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

export const categoryBodySchema = z.object({
  name: z
    .string({ error: "Nama kategori wajib diisi" })
    .trim()
    .min(2, "Nama kategori minimal 2 karakter")
    .max(100, "Nama kategori maksimal 100 karakter"),
  description: z
    .preprocess(
      (value) => (value === "" ? null : value),
      z.union([z.null(), z.string().trim().max(500, "Deskripsi maksimal 500 karakter")]),
    )
    .optional(),
});

export type CategoryListQuery = z.infer<typeof categoryListSchema>;
export type CategoryBodyInput = z.infer<typeof categoryBodySchema>;
