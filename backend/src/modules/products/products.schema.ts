import { z } from "zod";
import { emptyToUndefined, queryBooleanSchema } from "../../lib/validation";

const PRODUCT_SORT_FIELDS = ["name", "price", "stock", "expiryDate", "createdAt"] as const;

const optionalExpiryDateSchema = z
  .preprocess(
    (value) => (value === "" ? null : value),
    z.union([
      z.null(),
      z.coerce.date({ error: "Format tanggal kedaluwarsa tidak valid" }),
    ]),
  )
  .optional();

export const productFilterSchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  categoryId: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "categoryId harus berupa angka" })
      .int("categoryId harus bilangan bulat")
      .positive("categoryId harus lebih besar dari 0")
      .optional(),
  ),
  isActive: queryBooleanSchema,
  stockLevel: z.preprocess(
    emptyToUndefined,
    z.enum(["low", "out"], { error: "stockLevel harus bernilai 'low' atau 'out'" }).optional(),
  ),
});

export const productListSchema = productFilterSchema.extend({
  // Whitelist kolom sort mencegah klien menyuntikkan nama kolom sembarangan ke Prisma orderBy.
  sortBy: z.preprocess(
    emptyToUndefined,
    z
      .enum(PRODUCT_SORT_FIELDS, {
        error: "Kolom pengurutan (sortBy) tidak valid",
      })
      .default("createdAt"),
  ),
  order: z.preprocess(
    emptyToUndefined,
    z.enum(["asc", "desc"], { error: "Arah pengurutan harus 'asc' atau 'desc'" }).default("desc"),
  ),
  page: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1, "Halaman minimal 1").default(1),
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int()
      .min(1, "Limit minimal 1")
      .max(100, "Limit maksimal 100")
      .default(10),
  ),
});

const baseProductBodySchema = z.object({
  sku: z
    .string({ error: "SKU wajib diisi" })
    .trim()
    .min(2, "SKU minimal 2 karakter")
    .max(50, "SKU maksimal 50 karakter")
    .transform((val) => val.toUpperCase()),
  name: z
    .string({ error: "Nama produk wajib diisi" })
    .trim()
    .min(2, "Nama produk minimal 2 karakter")
    .max(150, "Nama produk maksimal 150 karakter"),
  categoryId: z.coerce
    .number({ error: "Kategori wajib dipilih" })
    .int("categoryId harus bilangan bulat")
    .positive("Kategori tidak valid"),
  price: z.coerce
    .number({ error: "Harga wajib diisi" })
    .int("Harga harus berupa bilangan bulat Rupiah")
    .min(0, "Harga tidak boleh negatif"),
  unit: z
    .string()
    .trim()
    .min(1, "Satuan minimal 1 karakter")
    .max(30, "Satuan maksimal 30 karakter")
    .default("pack"),
  expiryDate: optionalExpiryDateSchema,
  isActive: z.boolean().default(true),
});

export const createProductSchema = baseProductBodySchema.extend({
  stock: z.coerce
    .number({ error: "Stok awal harus berupa angka" })
    .int("Stok awal harus bilangan bulat")
    .min(0, "Stok awal tidak boleh negatif")
    .default(0),
});

// PUT /products/:id sengaja tidak menyertakan kolom stock agar stok hanya berubah lewat alur yang menulis StockLog.
export const updateProductSchema = baseProductBodySchema;

export const adjustStockSchema = z.object({
  quantityChange: z
    .number({ error: "Perubahan stok harus berupa angka" })
    .int("Perubahan stok harus bilangan bulat")
    .refine((val) => val !== 0, "Perubahan stok tidak boleh bernilai 0"),
  note: z
    .string({ error: "Catatan penyesuaian wajib diisi" })
    .trim()
    .min(1, "Catatan penyesuaian wajib diisi")
    .max(255, "Catatan maksimal 255 karakter"),
});

export type ProductListQuery = z.infer<typeof productListSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
