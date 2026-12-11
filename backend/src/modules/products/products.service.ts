import type { Prisma } from "../../generated/prisma/client";
import { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import type {
  AdjustStockInput,
  CreateProductInput,
  ProductListQuery,
  UpdateProductInput,
} from "./products.schema";

const LOW_STOCK_THRESHOLD = 10;

export function buildProductWhere(filter: {
  search?: string;
  categoryId?: number;
  isActive?: boolean;
  stockLevel?: "low" | "out";
}): Prisma.ProductWhereInput {
  return {
    ...(filter.categoryId !== undefined ? { categoryId: filter.categoryId } : {}),
    ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
    ...(filter.stockLevel === "out"
      ? { stock: 0 }
      : filter.stockLevel === "low"
        ? { stock: { gte: 1, lte: LOW_STOCK_THRESHOLD } }
        : {}),
    ...(filter.search
      ? {
          OR: [
            { name: { contains: filter.search, mode: "insensitive" } },
            { sku: { contains: filter.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

async function ensureCategoryExists(categoryId: number) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });

  if (!category) {
    throw new AppError(400, "VALIDATION_ERROR", "Kategori tidak ditemukan", [
      { field: "categoryId", message: "Kategori yang dipilih tidak ditemukan" },
    ]);
  }
}

export async function listProducts(query: ProductListQuery) {
  const where = buildProductWhere(query);

  const [data, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { [query.sortBy]: query.order },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        category: { select: { id: true, name: true } },
      },
    }),
    prisma.product.count({ where }),
  ]);

  return {
    data,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getProductById(id: number) {
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true } },
      stockLogs: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });

  if (!product) {
    throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan");
  }

  return product;
}

export async function createProduct(input: CreateProductInput) {
  await ensureCategoryExists(input.categoryId);

  return prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        sku: input.sku,
        name: input.name,
        categoryId: input.categoryId,
        price: input.price,
        stock: input.stock,
        unit: input.unit,
        expiryDate: input.expiryDate ?? null,
        isActive: input.isActive,
      },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    // Stok awal dicatat sebagai MANUAL_ADJUSTMENT agar total StockLog selalu cocok dengan Product.stock.
    if (input.stock > 0) {
      await tx.stockLog.create({
        data: {
          productId: created.id,
          type: "MANUAL_ADJUSTMENT",
          quantityChange: input.stock,
          stockAfter: input.stock,
          note: "Stok awal produk",
        },
      });
    }

    return created;
  });
}

export async function updateProduct(id: number, input: UpdateProductInput) {
  const existing = await prisma.product.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan");
  }

  await ensureCategoryExists(input.categoryId);

  // Kolom stock tidak disertakan agar PUT /products/:id tidak pernah memodifikasi stok secara langsung.
  return prisma.product.update({
    where: { id },
    data: {
      sku: input.sku,
      name: input.name,
      categoryId: input.categoryId,
      price: input.price,
      unit: input.unit,
      ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate } : {}),
      isActive: input.isActive,
    },
    include: {
      category: { select: { id: true, name: true } },
    },
  });
}

export async function deleteProduct(id: number) {
  const existing = await prisma.product.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan");
  }

  // Produk yang sudah pernah masuk pesanan dilarang dihapus agar histori transaksi tetap utuh.
  const orderItemCount = await prisma.orderItem.count({
    where: { productId: id },
  });

  if (orderItemCount > 0) {
    throw new AppError(
      409,
      "PRODUCT_INUSE",
      "Produk sudah pernah masuk pesanan dan tidak dapat dihapus. Nonaktifkan produk sebagai gantinya.",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.stockLog.deleteMany({ where: { productId: id } });
    await tx.product.delete({ where: { id } });
  });
}

export async function adjustProductStock(id: number, input: AdjustStockInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.product.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan");
    }

    if (input.quantityChange > 0) {
      await tx.product.update({
        where: { id },
        data: { stock: { increment: input.quantityChange } },
      });
    } else {
      // Update bersyarat atomik mencegah stok menjadi negatif saat permintaan pengurangan datang bersamaan.
      const deduction = Math.abs(input.quantityChange);
      const updated = await tx.product.updateMany({
        where: { id, stock: { gte: deduction } },
        data: { stock: { decrement: deduction } },
      });
      if (updated.count === 0) {
        throw new AppError(
          422,
          "INSUFFICIENT_STOCK",
          `Stok ${existing.name} tidak mencukupi untuk pengurangan ini`,
        );
      }
    }

    const updatedProduct = await tx.product.findUniqueOrThrow({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    await tx.stockLog.create({
      data: {
        productId: id,
        type: "MANUAL_ADJUSTMENT",
        quantityChange: input.quantityChange,
        stockAfter: updatedProduct.stock,
        note: input.note,
      },
    });

    return updatedProduct;
  });
}
