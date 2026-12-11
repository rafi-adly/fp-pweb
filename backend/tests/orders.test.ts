import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

async function resetTestDatabase() {
  await prisma.stockLog.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
}

async function createCategoryFixture(name = "Olahan Beku") {
  return prisma.category.create({ data: { name } });
}

async function createProductFixture(params: {
  categoryId: number;
  sku: string;
  name: string;
  price?: number;
  stock: number;
  isActive?: boolean;
  expiryDate?: Date | null;
}) {
  return prisma.product.create({
    data: {
      categoryId: params.categoryId,
      sku: params.sku,
      name: params.name,
      price: params.price ?? 35000,
      stock: params.stock,
      unit: "pack",
      isActive: params.isActive ?? true,
      expiryDate: params.expiryDate ?? null,
    },
  });
}

async function createOrderViaApi(items: { productId: number; quantity: number }[], customerName = "Budi Pelanggan") {
  const res = await request(app).post("/api/orders").send({
    customerName,
    customerPhone: "081234567890",
    address: "Jl. Keputih ITS No. 10, Surabaya",
    note: "Pesanan uji",
    items,
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: number; orderNo: string; status: string; totalAmount: number };
}

describe("Skenario T1 — Konfirmasi pesanan berhasil (potong stok & tulis StockLog)", () => {
  beforeEach(resetTestDatabase);

  it("T1: pesanan 2 Nugget Ayam + 1 Sosis Sapi dikonfirmasi -> status CONFIRMED, stok berkurang, 2 StockLog tercatat", async () => {
    const cat = await createCategoryFixture();
    const nugget = await createProductFixture({
      categoryId: cat.id,
      sku: "T1-NUG",
      name: "Nugget Ayam",
      price: 35000,
      stock: 10,
    });
    const sosis = await createProductFixture({
      categoryId: cat.id,
      sku: "T1-SOS",
      name: "Sosis Sapi",
      price: 48000,
      stock: 6,
    });

    const order = await createOrderViaApi([
      { productId: nugget.id, quantity: 2 },
      { productId: sosis.id, quantity: 1 },
    ]);

    expect(order.status).toBe("PENDING");
    expect(order.totalAmount).toBe(2 * 35000 + 1 * 48000);

    const res = await request(app).post(`/api/orders/${order.id}/confirm`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("CONFIRMED");
    expect(res.body.data.confirmedAt).toBeTruthy();

    const nuggetAfter = await prisma.product.findUniqueOrThrow({ where: { id: nugget.id } });
    const sosisAfter = await prisma.product.findUniqueOrThrow({ where: { id: sosis.id } });
    expect(nuggetAfter.stock).toBe(8);
    expect(sosisAfter.stock).toBe(5);

    const logs = await prisma.stockLog.findMany({
      where: { orderId: order.id },
      orderBy: { productId: "asc" },
    });
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({
      productId: nugget.id,
      type: "ORDER_CONFIRMED",
      quantityChange: -2,
      stockAfter: 8,
    });
    expect(logs[1]).toMatchObject({
      productId: sosis.id,
      type: "ORDER_CONFIRMED",
      quantityChange: -1,
      stockAfter: 5,
    });
  });
});

describe("Skenario T2 — Stok tidak mencukupi (negative case & bukti rollback)", () => {
  beforeEach(resetTestDatabase);

  it("T2: konfirmasi gagal 422 bila salah satu produk stok 0 -> status tetap PENDING, stok produk lain tidak berubah, 0 StockLog", async () => {
    const cat = await createCategoryFixture();
    const nugget = await createProductFixture({
      categoryId: cat.id,
      sku: "T2-NUG",
      name: "Nugget Ayam",
      price: 35000,
      stock: 5,
    });
    const sosisHabis = await createProductFixture({
      categoryId: cat.id,
      sku: "T2-SOS",
      name: "Sosis Sapi",
      price: 48000,
      stock: 0,
    });

    const order = await createOrderViaApi([
      { productId: nugget.id, quantity: 2 },
      { productId: sosisHabis.id, quantity: 1 },
    ]);

    const res = await request(app).post(`/api/orders/${order.id}/confirm`);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");

    const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    const nuggetAfter = await prisma.product.findUniqueOrThrow({ where: { id: nugget.id } });
    const sosisAfter = await prisma.product.findUniqueOrThrow({ where: { id: sosisHabis.id } });
    const logCount = await prisma.stockLog.count({ where: { orderId: order.id } });

    expect(orderAfter.status).toBe("PENDING");
    expect(orderAfter.confirmedAt).toBeNull();
    expect(nuggetAfter.stock).toBe(5); // bukti rollback: produk pertama tidak ikut terpotong
    expect(sosisAfter.stock).toBe(0);
    expect(logCount).toBe(0);
  });
});

describe("Skenario T3 — Permintaan berulang, pembatalan, & dua konfirmasi serentak (R3)", () => {
  beforeEach(resetTestDatabase);

  it("T3a & T3b: konfirmasi ulang pesanan CONFIRMED -> 409 (stok sama); batalkan CONFIRMED -> stok kembali + StockLog positif", async () => {
    const cat = await createCategoryFixture();
    const nugget = await createProductFixture({
      categoryId: cat.id,
      sku: "T3-NUG",
      name: "Nugget Ayam",
      price: 35000,
      stock: 10,
    });
    const sosis = await createProductFixture({
      categoryId: cat.id,
      sku: "T3-SOS",
      name: "Sosis Sapi",
      price: 48000,
      stock: 8,
    });

    const order = await createOrderViaApi([
      { productId: nugget.id, quantity: 3 },
      { productId: sosis.id, quantity: 2 },
    ]);

    const firstConfirm = await request(app).post(`/api/orders/${order.id}/confirm`);
    expect(firstConfirm.status).toBe(200);

    // Konfirmasi ulang harus ditolak 409 dan tidak mengubah stok maupun log.
    const secondConfirm = await request(app).post(`/api/orders/${order.id}/confirm`);
    expect(secondConfirm.status).toBe(409);
    expect(secondConfirm.body.error.code).toBe("INVALID_TRANSITION");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: nugget.id } })).stock).toBe(7);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: sosis.id } })).stock).toBe(6);
    expect(await prisma.stockLog.count({ where: { orderId: order.id } })).toBe(2);

    // Batalkan pesanan CONFIRMED -> stok kembali 10 & 8, tambah 2 StockLog ORDER_CANCELLED positif.
    const cancelled = await request(app).post(`/api/orders/${order.id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");
    expect(cancelled.body.data.cancelledAt).toBeTruthy();

    expect((await prisma.product.findUniqueOrThrow({ where: { id: nugget.id } })).stock).toBe(10);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: sosis.id } })).stock).toBe(8);

    const cancelLogs = await prisma.stockLog.findMany({
      where: { orderId: order.id, type: "ORDER_CANCELLED" },
      orderBy: { productId: "asc" },
    });
    expect(cancelLogs).toHaveLength(2);
    expect(cancelLogs[0]).toMatchObject({ productId: nugget.id, quantityChange: 3, stockAfter: 10 });
    expect(cancelLogs[1]).toMatchObject({ productId: sosis.id, quantityChange: 2, stockAfter: 8 });
  });

  it("T3c: dua permintaan konfirmasi serentak (Promise.all) -> tepat satu 200 & satu 409, stok hanya terpotong sekali", async () => {
    const cat = await createCategoryFixture();
    const nugget = await createProductFixture({
      categoryId: cat.id,
      sku: "T3C-NUG",
      name: "Nugget Ayam",
      price: 35000,
      stock: 10,
    });

    const order = await createOrderViaApi([{ productId: nugget.id, quantity: 4 }]);

    const [resA, resB] = await Promise.all([
      request(app).post(`/api/orders/${order.id}/confirm`),
      request(app).post(`/api/orders/${order.id}/confirm`),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const failed = resA.status === 409 ? resA : resB;
    expect(failed.body.error.code).toBe("INVALID_TRANSITION");

    // Stok wajib terpotong 1x (10 - 4 = 6), bukan 2x (2), dan StockLog hanya 1 baris.
    const nuggetAfter = await prisma.product.findUniqueOrThrow({ where: { id: nugget.id } });
    expect(nuggetAfter.stock).toBe(6);
    expect(await prisma.stockLog.count({ where: { orderId: order.id } })).toBe(1);
  });
});

describe("Aturan R1–R2: Transisi penuh, transisi ilegal, CRUD PENDING, & validasi", () => {
  beforeEach(resetTestDatabase);

  it("menjalankan alur penuh PENDING -> CONFIRMED -> SHIPPED -> COMPLETED dan menolak transisi ilegal (409)", async () => {
    const cat = await createCategoryFixture();
    const prod = await createProductFixture({
      categoryId: cat.id,
      sku: "FLOW-01",
      name: "Dimsum Ayam",
      price: 39000,
      stock: 10,
    });

    const order = await createOrderViaApi([{ productId: prod.id, quantity: 2 }]);

    // Ilegal: kirim langsung dari PENDING
    const earlyShip = await request(app).post(`/api/orders/${order.id}/ship`);
    expect(earlyShip.status).toBe(409);
    expect(earlyShip.body.error.code).toBe("INVALID_TRANSITION");

    expect((await request(app).post(`/api/orders/${order.id}/confirm`)).status).toBe(200);

    // Ilegal: ubah/hapus pesanan setelah CONFIRMED
    const putConfirmed = await request(app).put(`/api/orders/${order.id}`).send({
      customerName: "Ubah Nama",
      customerPhone: "081234567890",
      address: "Surabaya Timur",
      items: [{ productId: prod.id, quantity: 1 }],
    });
    expect(putConfirmed.status).toBe(409);
    expect((await request(app).delete(`/api/orders/${order.id}`)).status).toBe(409);

    const shipped = await request(app).post(`/api/orders/${order.id}/ship`);
    expect(shipped.status).toBe(200);
    expect(shipped.body.data.status).toBe("SHIPPED");
    expect(shipped.body.data.shippedAt).toBeTruthy();

    // Ilegal: SHIPPED -> CONFIRMED atau SHIPPED -> CANCELLED
    expect((await request(app).post(`/api/orders/${order.id}/confirm`)).status).toBe(409);
    expect((await request(app).post(`/api/orders/${order.id}/cancel`)).status).toBe(409);

    const completed = await request(app).post(`/api/orders/${order.id}/complete`);
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe("COMPLETED");
    expect(completed.body.data.completedAt).toBeTruthy();
  });

  it("menjalankan percabangan tolak (PENDING -> REJECTED) dan wajib alasan non-kosong", async () => {
    const cat = await createCategoryFixture();
    const prod = await createProductFixture({
      categoryId: cat.id,
      sku: "REJ-01",
      name: "Siomay Ikan",
      price: 34000,
      stock: 10,
    });
    const order = await createOrderViaApi([{ productId: prod.id, quantity: 2 }]);

    const emptyReason = await request(app).post(`/api/orders/${order.id}/reject`).send({ reason: "" });
    expect(emptyReason.status).toBe(400);
    expect(emptyReason.body.error.code).toBe("VALIDATION_ERROR");

    const rejected = await request(app)
      .post(`/api/orders/${order.id}/reject`)
      .send({ reason: "Alamat di luar jangkauan pengiriman beku" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe("REJECTED");
    expect(rejected.body.data.rejectedAt).toBeTruthy();
    expect(rejected.body.data.rejectReason).toBe("Alamat di luar jangkauan pengiriman beku");

    // Stok tidak berubah & tidak bisa dikonfirmasi lagi
    expect((await prisma.product.findUniqueOrThrow({ where: { id: prod.id } })).stock).toBe(10);
    expect((await request(app).post(`/api/orders/${order.id}/confirm`)).status).toBe(409);
  });

  it("menghitung unitPrice & totalAmount di backend, mendukung PUT/DELETE PENDING, dan menolak input tidak valid", async () => {
    const cat = await createCategoryFixture();
    const prod = await createProductFixture({
      categoryId: cat.id,
      sku: "PRC-01",
      name: "Kentang Goreng",
      price: 37000,
      stock: 20,
    });

    // Klien mengirim harga palsu & total palsu -> backend harus mengabaikannya
    const created = await request(app).post("/api/orders").send({
      customerName: "Siti",
      customerPhone: "081234567891",
      address: "Jl. Mulyosari No. 1",
      totalAmount: 1,
      status: "CONFIRMED",
      items: [{ productId: prod.id, quantity: 2, unitPrice: 1 }],
    });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe("PENDING");
    expect(created.body.data.totalAmount).toBe(74000);
    expect(created.body.data.items[0].unitPrice).toBe(37000);

    // Naikkan harga produk lalu ubah pesanan PENDING -> unitPrice & totalAmount disegarkan dari DB
    await prisma.product.update({ where: { id: prod.id }, data: { price: 40000 } });
    const updated = await request(app).put(`/api/orders/${created.body.data.id}`).send({
      customerName: "Siti Updated",
      customerPhone: "081234567891",
      address: "Jl. Mulyosari No. 2",
      items: [{ productId: prod.id, quantity: 3 }],
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.totalAmount).toBe(120000);
    expect(updated.body.data.items[0].unitPrice).toBe(40000);

    // Hapus pesanan PENDING -> 204 & OrderItem ikut terhapus cascade
    const deleted = await request(app).delete(`/api/orders/${created.body.data.id}`);
    expect(deleted.status).toBe(204);
    expect(await prisma.orderItem.count({ where: { orderId: created.body.data.id } })).toBe(0);

    // Validasi negatif: quantity 0, quantity 51, produk ganda
    const qtyZero = await request(app).post("/api/orders").send({
      customerName: "Uji",
      customerPhone: "081234567892",
      address: "Surabaya",
      items: [{ productId: prod.id, quantity: 0 }],
    });
    expect(qtyZero.status).toBe(400);

    const dupItem = await request(app).post("/api/orders").send({
      customerName: "Uji",
      customerPhone: "081234567892",
      address: "Surabaya",
      items: [
        { productId: prod.id, quantity: 1 },
        { productId: prod.id, quantity: 2 },
      ],
    });
    expect(dupItem.status).toBe(400);
    expect(dupItem.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("menolak produk nonaktif (PRODUCT_INACTIVE) & kedaluwarsa (PRODUCT_EXPIRED) saat buat pesanan maupun konfirmasi (rollback)", async () => {
    const cat = await createCategoryFixture();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const activeProd = await createProductFixture({
      categoryId: cat.id,
      sku: "ACT-01",
      name: "Nugget Aktif",
      price: 35000,
      stock: 10,
    });
    const inactiveProd = await createProductFixture({
      categoryId: cat.id,
      sku: "INA-01",
      name: "Katsu Nonaktif",
      price: 38000,
      stock: 10,
      isActive: false,
    });
    const expiredProd = await createProductFixture({
      categoryId: cat.id,
      sku: "EXP-01",
      name: "Risol Kedaluwarsa",
      price: 28000,
      stock: 10,
      expiryDate: yesterday,
    });

    // Titik ke-1: saat buat pesanan
    const resInactive = await request(app).post("/api/orders").send({
      customerName: "Ani",
      customerPhone: "081234567893",
      address: "Surabaya",
      items: [{ productId: inactiveProd.id, quantity: 1 }],
    });
    expect(resInactive.status).toBe(422);
    expect(resInactive.body.error.code).toBe("PRODUCT_INACTIVE");

    const resExpired = await request(app).post("/api/orders").send({
      customerName: "Ani",
      customerPhone: "081234567893",
      address: "Surabaya",
      items: [{ productId: expiredProd.id, quantity: 1 }],
    });
    expect(resExpired.status).toBe(422);
    expect(resExpired.body.error.code).toBe("PRODUCT_EXPIRED");

    // Titik ke-2: produk valid saat dipesan, lalu kedaluwarsa sebelum dikonfirmasi -> 422 PRODUCT_EXPIRED + rollback
    const willExpire = await createProductFixture({
      categoryId: cat.id,
      sku: "EXP-02",
      name: "Dimsum Besok Expired",
      price: 39000,
      stock: 10,
      expiryDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const order = await createOrderViaApi([
      { productId: activeProd.id, quantity: 2 },
      { productId: willExpire.id, quantity: 1 },
    ]);

    await prisma.product.update({ where: { id: willExpire.id }, data: { expiryDate: yesterday } });

    const confirmExpired = await request(app).post(`/api/orders/${order.id}/confirm`);
    expect(confirmExpired.status).toBe(422);
    expect(confirmExpired.body.error.code).toBe("PRODUCT_EXPIRED");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: activeProd.id } })).stock).toBe(10);
  });
});

describe("Daftar Pesanan (GET /api/orders dengan buildOrderWhere, sort whitelist, & pagination)", () => {
  beforeEach(resetTestDatabase);

  it("mendukung search, filter status & tanggal, sort whitelist, pagination, dan tolak sortBy ilegal (400)", async () => {
    const cat = await createCategoryFixture();
    const prod = await createProductFixture({
      categoryId: cat.id,
      sku: "LST-01",
      name: "Nugget",
      price: 20000,
      stock: 50,
    });

    await prisma.order.createMany({
      data: [
        {
          orderNo: "NF-20261201-0001",
          customerName: "Andi Pertama",
          customerPhone: "08111",
          address: "Surabaya",
          status: "PENDING",
          totalAmount: 40000,
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
        },
        {
          orderNo: "NF-20261205-0002",
          customerName: "Budi Kedua",
          customerPhone: "08222",
          address: "Surabaya",
          status: "CONFIRMED",
          totalAmount: 100000,
          createdAt: new Date("2026-12-05T10:00:00.000Z"),
        },
        {
          orderNo: "NF-20261209-0003",
          customerName: "Andi Ketiga",
          customerPhone: "08333",
          address: "Surabaya",
          status: "PENDING",
          totalAmount: 60000,
          createdAt: new Date("2026-12-09T14:00:00.000Z"),
        },
      ],
    });
    expect(prod.id).toBeGreaterThan(0);

    const bySearch = await request(app).get("/api/orders?search=andi");
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.meta.total).toBe(2);

    const byStatus = await request(app).get("/api/orders?status=CONFIRMED");
    expect(byStatus.status).toBe(200);
    expect(byStatus.body.meta.total).toBe(1);
    expect(byStatus.body.data[0].orderNo).toBe("NF-20261205-0002");

    // Normalisasi dateTo=2026-12-09 harus mencakup pesanan jam 14:00:00Z pada 2026-12-09
    const byDateRange = await request(app).get("/api/orders?dateFrom=2026-12-05&dateTo=2026-12-09");
    expect(byDateRange.status).toBe(200);
    expect(byDateRange.body.meta.total).toBe(2);

    // Sort totalAmount asc + pagination page 1 vs page 2
    const page1 = await request(app).get("/api/orders?sortBy=totalAmount&order=asc&page=1&limit=2");
    const page2 = await request(app).get("/api/orders?sortBy=totalAmount&order=asc&page=2&limit=2");
    expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(page1.body.data.map((o: { orderNo: string }) => o.orderNo)).toEqual([
      "NF-20261201-0001",
      "NF-20261209-0003",
    ]);
    expect(page2.body.data.map((o: { orderNo: string }) => o.orderNo)).toEqual([
      "NF-20261205-0002",
    ]);

    const illegalSort = await request(app).get("/api/orders?sortBy=hacker");
    expect(illegalSort.status).toBe(400);
    expect(illegalSort.body.error.code).toBe("VALIDATION_ERROR");
  });
});

afterAll(async () => {
  await resetTestDatabase();
  await prisma.$disconnect();
});
