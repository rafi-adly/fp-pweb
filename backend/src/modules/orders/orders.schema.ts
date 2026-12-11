import { z } from "zod";
import { emptyToUndefined } from "../../lib/validation";

const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "SHIPPED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;

const ORDER_SORT_FIELDS = ["createdAt", "totalAmount", "customerName", "orderNo"] as const;

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Jika klien mengirim tanggal murni YYYY-MM-DD pada dateTo, normalkan ke akhir hari UTC (23:59:59.999Z)
// agar seluruh pesanan pada tanggal tersebut ikut tercakup dalam filter.
function normalizeDateToInput(value: unknown): unknown {
  if (value === "" || value === undefined) return undefined;
  if (typeof value === "string" && DATE_ONLY_REGEX.test(value.trim())) {
    return `${value.trim()}T23:59:59.999Z`;
  }
  return value;
}

// Skema filter diekspor agar dipakai bersama oleh GET /orders DAN GET /dashboard/summary (menjamin uji T4).
export const orderFilterSchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  status: z.preprocess(
    emptyToUndefined,
    z.enum(ORDER_STATUSES, { error: "Status pesanan tidak valid" }).optional(),
  ),
  dateFrom: z.preprocess(
    emptyToUndefined,
    z.coerce.date({ error: "Format dateFrom tidak valid" }).optional(),
  ),
  dateTo: z.preprocess(
    normalizeDateToInput,
    z.coerce.date({ error: "Format dateTo tidak valid" }).optional(),
  ),
});

export const orderListSchema = orderFilterSchema.extend({
  // Whitelist kolom sort mencegah injeksi nama kolom sembarangan ke Prisma orderBy.
  sortBy: z.preprocess(
    emptyToUndefined,
    z
      .enum(ORDER_SORT_FIELDS, {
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

const orderItemInputSchema = z.object({
  productId: z.coerce
    .number({ error: "Produk wajib dipilih" })
    .int("productId harus bilangan bulat")
    .positive("productId tidak valid"),
  quantity: z.coerce
    .number({ error: "Jumlah item wajib diisi" })
    .int("Jumlah item harus bilangan bulat")
    .min(1, "Jumlah item minimal 1")
    .max(50, "Jumlah item maksimal 50"),
});

export const orderBodySchema = z.object({
  customerName: z
    .string({ error: "Nama pelanggan wajib diisi" })
    .trim()
    .min(2, "Nama pelanggan minimal 2 karakter")
    .max(120, "Nama pelanggan maksimal 120 karakter"),
  customerPhone: z
    .string({ error: "Nomor telepon pelanggan wajib diisi" })
    .trim()
    .min(6, "Nomor telepon minimal 6 karakter")
    .max(30, "Nomor telepon maksimal 30 karakter"),
  address: z
    .string({ error: "Alamat pengiriman wajib diisi" })
    .trim()
    .min(5, "Alamat pengiriman minimal 5 karakter")
    .max(500, "Alamat pengiriman maksimal 500 karakter"),
  note: z
    .preprocess(
      (value) => (value === "" ? null : value),
      z.union([z.null(), z.string().trim().max(500, "Catatan maksimal 500 karakter")]),
    )
    .optional(),
  items: z
    .array(orderItemInputSchema, { error: "Daftar item pesanan wajib diisi" })
    .min(1, "Pesanan harus memiliki minimal 1 item")
    .superRefine((items, ctx) => {
      const seen = new Set<number>();
      items.forEach((item, index) => {
        if (seen.has(item.productId)) {
          ctx.addIssue({
            code: "custom",
            path: [index, "productId"],
            message: "Produk tidak boleh ganda dalam satu pesanan",
          });
        }
        seen.add(item.productId);
      });
    }),
});

export const rejectOrderSchema = z.object({
  reason: z
    .string({ error: "Alasan penolakan wajib diisi" })
    .trim()
    .min(3, "Alasan penolakan minimal 3 karakter")
    .max(500, "Alasan penolakan maksimal 500 karakter"),
});

export type OrderFilterQuery = z.infer<typeof orderFilterSchema>;
export type OrderListQuery = z.infer<typeof orderListSchema>;
export type OrderBodyInput = z.infer<typeof orderBodySchema>;
export type RejectOrderInput = z.infer<typeof rejectOrderSchema>;
