import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

async function resetTestDatabase() {
  // Bersihkan seluruh tabel dari anak ke induk sebelum tiap skenario agar uji independen.
  await prisma.stockLog.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
}

describe("Modul Categories (CRUD & integritas relasi)", () => {
  beforeEach(resetTestDatabase);

  it("mendukung CRUD penuh kategori, pencarian, dan tolak duplikat nama (409)", async () => {
    const created = await request(app)
      .post("/api/categories")
      .send({ name: "Olahan Ayam", description: "Nugget dan karage" });

    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe("Olahan Ayam");
    const catId = created.body.data.id as number;

    const dup = await request(app)
      .post("/api/categories")
      .send({ name: "Olahan Ayam" });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("DUPLICATE_ENTRY");

    const listed = await request(app).get("/api/categories?search=ayam");
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);

    const detail = await request(app).get(`/api/categories/${catId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(catId);

    const updated = await request(app)
      .put(`/api/categories/${catId}`)
      .send({ name: "Nugget & Ayam", description: "Deskripsi baru" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("Nugget & Ayam");

    const deleted = await request(app).delete(`/api/categories/${catId}`);
    expect(deleted.status).toBe(204);

    const missing = await request(app).get(`/api/categories/${catId}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
  });

  it("menolak penghapusan kategori dengan 409 bila masih memiliki produk", async () => {
    const category = await prisma.category.create({
      data: { name: "Sosis & Bakso" },
    });

    await prisma.product.create({
      data: {
        sku: "TST-SOS-001",
        name: "Sosis Sapi",
        categoryId: category.id,
        price: 45000,
        stock: 10,
      },
    });

    const res = await request(app).delete(`/api/categories/${category.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CATEGORY_IN_USE");
  });
});

describe("Modul Products (CRUD, daftar dengan search/filter/sort/pagination, & validasi)", () => {
  beforeEach(resetTestDatabase);

  it("mencatat StockLog awal saat membuat produk dan menjaga PUT tidak mengubah stok", async () => {
    const category = await prisma.category.create({
      data: { name: "Nugget" },
    });

    const created = await request(app).post("/api/products").send({
      sku: "nf-nug-100",
      name: "Nugget Ayam Crispy",
      categoryId: category.id,
      price: 35000,
      stock: 15,
      unit: "pack",
    });

    expect(created.status).toBe(201);
    expect(created.body.data.sku).toBe("NF-NUG-100");
    expect(created.body.data.stock).toBe(15);

    const productId = created.body.data.id as number;
    const initialLogs = await prisma.stockLog.findMany({ where: { productId } });
    expect(initialLogs).toHaveLength(1);
    expect(initialLogs[0]).toMatchObject({
      type: "MANUAL_ADJUSTMENT",
      quantityChange: 15,
      stockAfter: 15,
    });

    // Klien mencoba mengirim stock=999 lewat PUT — backend wajib mengabaikan perubahan stok.
    const updated = await request(app).put(`/api/products/${productId}`).send({
      sku: "NF-NUG-100",
      name: "Nugget Ayam Spesial",
      categoryId: category.id,
      price: 37000,
      stock: 999,
      unit: "pack",
      isActive: true,
    });

    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("Nugget Ayam Spesial");
    expect(updated.body.data.price).toBe(37000);
    expect(updated.body.data.stock).toBe(15);

    const logsAfterPut = await prisma.stockLog.findMany({ where: { productId } });
    expect(logsAfterPut).toHaveLength(1);
  });

  it("mendukung search, filter (categoryId, isActive, stockLevel), sort whitelist, dan pagination akurat", async () => {
    const catAyam = await prisma.category.create({ data: { name: "Ayam" } });
    const catSosis = await prisma.category.create({ data: { name: "Sosis" } });

    await prisma.product.createMany({
      data: [
        { sku: "TST-01", name: "Nugget A", categoryId: catAyam.id, price: 30000, stock: 25, isActive: true },
        { sku: "TST-02", name: "Nugget B", categoryId: catAyam.id, price: 40000, stock: 5, isActive: true },
        { sku: "TST-03", name: "Katsu Nonaktif", categoryId: catAyam.id, price: 35000, stock: 8, isActive: false },
        { sku: "TST-04", name: "Sosis Habis", categoryId: catSosis.id, price: 50000, stock: 0, isActive: true },
        { sku: "TST-05", name: "Bakso Sapi", categoryId: catSosis.id, price: 20000, stock: 10, isActive: true },
      ],
    });

    // Filter search + categoryId
    const bySearch = await request(app).get(`/api/products?search=nugget&categoryId=${catAyam.id}`);
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.meta.total).toBe(2);

    // Filter isActive=false (menguji parsing boolean eksplisit, bukan z.coerce.boolean)
    const inactiveOnly = await request(app).get("/api/products?isActive=false");
    expect(inactiveOnly.status).toBe(200);
    expect(inactiveOnly.body.meta.total).toBe(1);
    expect(inactiveOnly.body.data[0].sku).toBe("TST-03");

    // Filter stockLevel=low (1..10) & stockLevel=out (0)
    const lowStock = await request(app).get("/api/products?stockLevel=low&isActive=true");
    expect(lowStock.status).toBe(200);
    expect(lowStock.body.meta.total).toBe(2);

    const outStock = await request(app).get("/api/products?stockLevel=out");
    expect(outStock.status).toBe(200);
    expect(outStock.body.meta.total).toBe(1);
    expect(outStock.body.data[0].sku).toBe("TST-04");

    // Sort price asc + pagination halaman 1 vs halaman 2 berbeda dan meta akurat
    const page1 = await request(app).get("/api/products?sortBy=price&order=asc&page=1&limit=2");
    const page2 = await request(app).get("/api/products?sortBy=price&order=asc&page=2&limit=2");

    expect(page1.status).toBe(200);
    expect(page2.status).toBe(200);
    expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(page1.body.data.map((p: { sku: string }) => p.sku)).toEqual(["TST-05", "TST-01"]);
    expect(page2.body.data.map((p: { sku: string }) => p.sku)).toEqual(["TST-03", "TST-02"]);
  });

  it("menolak query dan body tidak valid dengan 400 VALIDATION_ERROR per-field", async () => {
    const illegalSort = await request(app).get("/api/products?sortBy=hacker");
    expect(illegalSort.status).toBe(400);
    expect(illegalSort.body.error.code).toBe("VALIDATION_ERROR");
    expect(illegalSort.body.error.details[0].field).toBe("sortBy");

    const badLimit = await request(app).get("/api/products?limit=101");
    expect(badLimit.status).toBe(400);

    const badId = await request(app).get("/api/products/abc");
    expect(badId.status).toBe(400);
    expect(badId.body.error.details[0].field).toBe("id");

    const badBody = await request(app).post("/api/products").send({
      sku: "",
      name: "A",
      categoryId: 1,
      price: -100,
    });
    expect(badBody.status).toBe(400);
    expect(badBody.body.error.code).toBe("VALIDATION_ERROR");
    expect(badBody.body.error.details.length).toBeGreaterThanOrEqual(2);
  });

  it("menolak DELETE produk 409 bila sudah masuk OrderItem, dan menghapus bersih bila belum pernah dipesan", async () => {
    const category = await prisma.category.create({ data: { name: "Seafood" } });

    const unused = await request(app).post("/api/products").send({
      sku: "TST-UNUSED",
      name: "Fish Ball",
      categoryId: category.id,
      price: 30000,
      stock: 5,
    });
    const unusedId = unused.body.data.id as number;

    const delUnused = await request(app).delete(`/api/products/${unusedId}`);
    expect(delUnused.status).toBe(204);
    expect(await prisma.stockLog.count({ where: { productId: unusedId } })).toBe(0);

    const used = await prisma.product.create({
      data: {
        sku: "TST-USED",
        name: "Udang Kupas",
        categoryId: category.id,
        price: 65000,
        stock: 10,
      },
    });
    await prisma.order.create({
      data: {
        orderNo: "NF-TEST-0001",
        customerName: "Pelanggan Uji",
        customerPhone: "081200000001",
        address: "Surabaya",
        totalAmount: 65000,
        items: { create: [{ productId: used.id, quantity: 1, unitPrice: 65000 }] },
      },
    });

    const delUsed = await request(app).delete(`/api/products/${used.id}`);
    expect(delUsed.status).toBe(409);
    expect(delUsed.body.error.code).toBe("PRODUCT_INUSE");
  });
});

describe("Penyesuaian Stok (POST /api/products/:id/adjust-stock)", () => {
  beforeEach(resetTestDatabase);

  it("menambah & mengurangi stok secara atomik serta menulis StockLog, dan menolak jika hasil negatif (422)", async () => {
    const category = await prisma.category.create({ data: { name: "Dimsum" } });
    const created = await request(app).post("/api/products").send({
      sku: "TST-DIM-01",
      name: "Dimsum Ayam",
      categoryId: category.id,
      price: 39000,
      stock: 10,
    });
    const productId = created.body.data.id as number;

    const restock = await request(app)
      .post(`/api/products/${productId}/adjust-stock`)
      .send({ quantityChange: 5, note: "Restok dari supplier" });
    expect(restock.status).toBe(200);
    expect(restock.body.data.stock).toBe(15);

    const deduct = await request(app)
      .post(`/api/products/${productId}/adjust-stock`)
      .send({ quantityChange: -4, note: "Kemasan bocor di freezer" });
    expect(deduct.status).toBe(200);
    expect(deduct.body.data.stock).toBe(11);

    const tooMuch = await request(app)
      .post(`/api/products/${productId}/adjust-stock`)
      .send({ quantityChange: -20, note: "Koreksi berlebih" });
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.error.code).toBe("INSUFFICIENT_STOCK");

    // Pastikan stok tetap 11 dan hanya ada 3 log (awal + restok + koreksi -4).
    const afterProduct = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(afterProduct.stock).toBe(11);
    const logs = await prisma.stockLog.findMany({
      where: { productId },
      orderBy: { id: "asc" },
    });
    expect(logs).toHaveLength(3);
    expect(logs.map((l) => [l.quantityChange, l.stockAfter])).toEqual([
      [10, 10],
      [5, 15],
      [-4, 11],
    ]);

    // Validasi negatif: quantityChange=0 dan note kosong -> 400
    const zeroDelta = await request(app)
      .post(`/api/products/${productId}/adjust-stock`)
      .send({ quantityChange: 0, note: "" });
    expect(zeroDelta.status).toBe(400);
    expect(zeroDelta.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("Modul Options (/api/options/*)", () => {
  beforeEach(resetTestDatabase);

  it("mengembalikan opsi categories, products (termasuk activeOnly & isExpired), dan order-statuses tanpa pagination", async () => {
    const cat = await prisma.category.create({ data: { name: "Kentang" } });
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

    await prisma.product.createMany({
      data: [
        {
          sku: "TST-KNT-1",
          name: "Kentang Aktif",
          categoryId: cat.id,
          price: 37000,
          stock: 12,
          isActive: true,
          expiryDate: yesterday,
        },
        {
          sku: "TST-KNT-2",
          name: "Kentang Nonaktif",
          categoryId: cat.id,
          price: 35000,
          stock: 5,
          isActive: false,
        },
      ],
    });

    const catOpt = await request(app).get("/api/options/categories");
    expect(catOpt.status).toBe(200);
    expect(catOpt.body.meta).toBeUndefined();
    expect(catOpt.body.data).toEqual([{ value: cat.id, label: "Kentang" }]);

    const prodAll = await request(app).get("/api/options/products");
    expect(prodAll.status).toBe(200);
    expect(prodAll.body.data).toHaveLength(2);

    const prodActive = await request(app).get("/api/options/products?activeOnly=true");
    expect(prodActive.status).toBe(200);
    expect(prodActive.body.data).toHaveLength(1);
    expect(prodActive.body.data[0]).toMatchObject({
      label: "Kentang Aktif (TST-KNT-1)",
      price: 37000,
      stock: 12,
      isActive: true,
      isExpired: true,
    });

    const statusOpt = await request(app).get("/api/options/order-statuses");
    expect(statusOpt.status).toBe(200);
    expect(statusOpt.body.data).toHaveLength(6);
    expect(statusOpt.body.data[0]).toEqual({ value: "PENDING", label: "Menunggu" });
  });
});

afterAll(async () => {
  await resetTestDatabase();
  await prisma.$disconnect();
});
