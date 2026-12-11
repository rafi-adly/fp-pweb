import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

type StatusSummary = { status: string; label: string; count: number; amount: number };
type CategorySummary = { categoryId: number; name: string; quantity: number; amount: number };

async function resetTestDatabase() {
  await prisma.stockLog.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
}

async function seedDashboardFixture() {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const catNugget = await prisma.category.create({ data: { name: "Nugget & Ayam" } });
  const catSosis = await prisma.category.create({ data: { name: "Sosis & Bakso" } });

  const nugget = await prisma.product.create({
    data: {
      sku: "T4-NUG-1",
      name: "Nugget Crispy",
      categoryId: catNugget.id,
      price: 30000,
      stock: 25,
      expiryDate: new Date(now + 40 * dayMs),
      isActive: true,
    },
  });
  const sosisLow = await prisma.product.create({
    data: {
      sku: "T4-SOS-1",
      name: "Sosis Sapi",
      categoryId: catSosis.id,
      price: 50000,
      stock: 5, // stok rendah <= 10
      expiryDate: new Date(now + 7 * dayMs), // hampir kedaluwarsa <= 14 hari (isExpired: false)
      isActive: true,
    },
  });
  const sosisExpired = await prisma.product.create({
    data: {
      sku: "T4-SOS-2",
      name: "Bakso Kedaluwarsa",
      categoryId: catSosis.id,
      price: 20000,
      stock: 0, // stok habis (<= 10)
      expiryDate: new Date(now - 2 * dayMs), // sudah kedaluwarsa (isExpired: true)
      isActive: true,
    },
  });
  await prisma.product.create({
    data: {
      sku: "T4-INA-1",
      name: "Produk Nonaktif",
      categoryId: catNugget.id,
      price: 10000,
      stock: 2, // nonaktif: tidak boleh muncul di lowStock maupun expiringSoon
      expiryDate: new Date(now + 3 * dayMs),
      isActive: false,
    },
  });

  // Buat 5 pesanan lintas tanggal, pelanggan, dan status agar limit=1 selalu melampaui halaman 1.
  await prisma.order.create({
    data: {
      orderNo: "NF-20261201-0001",
      customerName: "Andi Satu",
      customerPhone: "0811",
      address: "Surabaya",
      status: "CONFIRMED",
      totalAmount: 110000,
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
      items: {
        create: [
          { productId: nugget.id, quantity: 2, unitPrice: 30000 }, // 60000
          { productId: sosisLow.id, quantity: 1, unitPrice: 50000 }, // 50000
        ],
      },
    },
  });
  await prisma.order.create({
    data: {
      orderNo: "NF-20261203-0002",
      customerName: "Andi Dua",
      customerPhone: "0812",
      address: "Surabaya",
      status: "COMPLETED",
      totalAmount: 90000,
      createdAt: new Date("2026-12-03T10:00:00.000Z"),
      items: {
        create: [{ productId: nugget.id, quantity: 3, unitPrice: 30000 }], // 90000
      },
    },
  });
  await prisma.order.create({
    data: {
      orderNo: "NF-20261205-0003",
      customerName: "Budi Tiga",
      customerPhone: "0813",
      address: "Surabaya",
      status: "CONFIRMED",
      totalAmount: 100000,
      createdAt: new Date("2026-12-05T15:00:00.000Z"),
      items: {
        create: [{ productId: sosisLow.id, quantity: 2, unitPrice: 50000 }], // 100000
      },
    },
  });
  await prisma.order.create({
    data: {
      orderNo: "NF-20261207-0004",
      customerName: "Andi Empat",
      customerPhone: "0814",
      address: "Surabaya",
      status: "PENDING",
      totalAmount: 30000,
      createdAt: new Date("2026-12-07T09:00:00.000Z"),
      items: {
        create: [{ productId: nugget.id, quantity: 1, unitPrice: 30000 }], // 30000
      },
    },
  });
  await prisma.order.create({
    data: {
      orderNo: "NF-20261208-0005",
      customerName: "Citra Lima",
      customerPhone: "0815",
      address: "Surabaya",
      status: "REJECTED",
      rejectReason: "Batal",
      totalAmount: 50000,
      createdAt: new Date("2026-12-08T18:00:00.000Z"),
      items: {
        create: [{ productId: sosisLow.id, quantity: 1, unitPrice: 50000 }], // 50000
      },
    },
  });

  return { catNugget, catSosis, sosisLow, sosisExpired };
}

describe("Skenario T4 — Dashboard sesuai data lintas halaman (GET /api/dashboard/summary)", () => {
  beforeEach(resetTestDatabase);

  it("T4: tanpa filter — jumlah byStatus = totalOrders = meta.total GET /orders (limit=1), termasuk data di halaman lain", async () => {
    await seedDashboardFixture();

    const [summaryRes, ordersRes] = await Promise.all([
      request(app).get("/api/dashboard/summary"),
      request(app).get("/api/orders?limit=1&page=1"),
    ]);

    expect(summaryRes.status).toBe(200);
    expect(ordersRes.status).toBe(200);

    const summary = summaryRes.body.data;
    const byStatus: StatusSummary[] = summary.byStatus;
    const byCategory: CategorySummary[] = summary.byCategory;

    // Halaman pertama hanya memuat 1 data, tetapi rekap dashboard harus mencakup seluruh 5 pesanan.
    expect(ordersRes.body.data).toHaveLength(1);
    expect(ordersRes.body.meta.total).toBe(5);
    expect(summary.totalOrders).toBe(ordersRes.body.meta.total);

    // Semua 6 status wajib muncul termasuk SHIPPED dan CANCELLED yang bernilai 0.
    expect(byStatus).toHaveLength(6);
    expect(byStatus.find((s) => s.status === "SHIPPED")).toMatchObject({ count: 0, amount: 0 });
    expect(byStatus.find((s) => s.status === "CANCELLED")).toMatchObject({ count: 0, amount: 0 });

    const sumStatusCount = byStatus.reduce((acc, s) => acc + s.count, 0);
    const sumStatusAmount = byStatus.reduce((acc, s) => acc + s.amount, 0);
    const sumCategoryAmount = byCategory.reduce((acc, c) => acc + c.amount, 0);

    expect(sumStatusCount).toBe(summary.totalOrders);
    expect(summary.totalAmount).toBe(380000);
    expect(sumStatusAmount).toBe(summary.totalAmount);
    expect(sumCategoryAmount).toBe(summary.totalAmount);

    // Omzet bersih: CONFIRMED (110k + 100k) + COMPLETED (90k) = 300k (tanpa PENDING 30k & REJECTED 50k).
    expect(summary.confirmedRevenue).toBe(300000);
    expect(summary.generatedAt).toBeTruthy();
  });

  it("T4: cocok dengan GET /orders (limit=1) untuk kombinasi filter search, status, dan rentang tanggal", async () => {
    await seedDashboardFixture();

    const filterCases = [
      {
        label: "search=andi",
        query: "search=andi",
        expectedOrders: 3,
        expectedTotal: 230000, // 110k + 90k + 30k
        expectedConfirmedRevenue: 200000, // 110k + 90k
      },
      {
        label: "status=CONFIRMED",
        query: "status=CONFIRMED",
        expectedOrders: 2,
        expectedTotal: 210000, // 110k + 100k
        expectedConfirmedRevenue: 210000,
      },
      {
        label: "dateFrom=2026-12-03&dateTo=2026-12-08",
        query: "dateFrom=2026-12-03&dateTo=2026-12-08",
        expectedOrders: 4, // 0002, 0003, 0004, 0005 (termasuk jam 18:00 pada 2026-12-08)
        expectedTotal: 270000, // 90k + 100k + 30k + 50k
        expectedConfirmedRevenue: 190000, // 90k + 100k
      },
      {
        label: "search=andi&status=PENDING",
        query: "search=andi&status=PENDING",
        expectedOrders: 1,
        expectedTotal: 30000,
        expectedConfirmedRevenue: 0,
      },
      {
        label: "status=REJECTED",
        query: "status=REJECTED",
        expectedOrders: 1,
        expectedTotal: 50000,
        expectedConfirmedRevenue: 0,
      },
    ];

    for (const tc of filterCases) {
      const [summaryRes, ordersRes] = await Promise.all([
        request(app).get(`/api/dashboard/summary?${tc.query}`),
        request(app).get(`/api/orders?${tc.query}&limit=1&page=1`),
      ]);

      expect(summaryRes.status).toBe(200);
      expect(ordersRes.status).toBe(200);

      const summary = summaryRes.body.data;
      const byStatus: StatusSummary[] = summary.byStatus;
      const byCategory: CategorySummary[] = summary.byCategory;

      expect(byStatus).toHaveLength(6);
      expect(summary.totalOrders).toBe(tc.expectedOrders);
      expect(summary.totalOrders).toBe(ordersRes.body.meta.total);
      expect(byStatus.reduce((s, r) => s + r.count, 0)).toBe(summary.totalOrders);
      expect(summary.totalAmount).toBe(tc.expectedTotal);
      expect(byCategory.reduce((s, c) => s + c.amount, 0)).toBe(tc.expectedTotal);
      expect(summary.confirmedRevenue).toBe(tc.expectedConfirmedRevenue);
    }
  });

  it("menampilkan peringatan lowStock (<=10) dan expiringSoon (<=14 hari + flag isExpired) hanya untuk produk aktif, serta tolak filter ilegal (400)", async () => {
    const { sosisLow, sosisExpired } = await seedDashboardFixture();

    const res = await request(app).get("/api/dashboard/summary");
    expect(res.status).toBe(200);

    const lowStockIds = res.body.data.lowStock.map((p: { id: number }) => p.id);
    expect(lowStockIds).toEqual([sosisExpired.id, sosisLow.id]); // urut stock asc (0 lalu 5); produk nonaktif tidak masuk

    const expiring = res.body.data.expiringSoon as { id: number; isExpired: boolean }[];
    expect(expiring).toHaveLength(2);
    expect(expiring[0]).toMatchObject({ id: sosisExpired.id, isExpired: true });
    expect(expiring[1]).toMatchObject({ id: sosisLow.id, isExpired: false });

    const invalidFilter = await request(app).get("/api/dashboard/summary?status=INVALID");
    expect(invalidFilter.status).toBe(400);
    expect(invalidFilter.body.error.code).toBe("VALIDATION_ERROR");
  });
});

afterAll(async () => {
  await resetTestDatabase();
  await prisma.$disconnect();
});
