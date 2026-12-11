import { Prisma, type OrderStatus } from "../../generated/prisma/client";
import { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getAllowedFromStatuses } from "./order.rules";
import type { OrderBodyInput, OrderFilterQuery, OrderListQuery } from "./orders.schema";

const ORDER_LIST_INCLUDE = {
  items: {
    orderBy: { id: "asc" as const },
    include: {
      product: {
        select: { id: true, sku: true, name: true, unit: true },
      },
    },
  },
};

const ORDER_DETAIL_INCLUDE = {
  ...ORDER_LIST_INCLUDE,
  stockLogs: {
    orderBy: { createdAt: "desc" as const },
    include: {
      product: {
        select: { id: true, sku: true, name: true },
      },
    },
  },
};

const TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 20_000,
};

// Satu fungsi filter dipakai bersama oleh daftar pesanan (GET /orders) DAN dashboard (GET /dashboard/summary)
// agar angka rekap selalu cocok persis dengan data yang difilter (uji T4).
export function buildOrderWhere(filter: OrderFilterQuery): Prisma.OrderWhereInput {
  return {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.search
      ? {
          OR: [
            { orderNo: { contains: filter.search, mode: "insensitive" } },
            { customerName: { contains: filter.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(filter.dateFrom || filter.dateTo
      ? {
          createdAt: {
            ...(filter.dateFrom ? { gte: filter.dateFrom } : {}),
            ...(filter.dateTo ? { lte: filter.dateTo } : {}),
          },
        }
      : {}),
  };
}

export async function listOrders(query: OrderListQuery) {
  const where = buildOrderWhere(query);

  const [data, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { [query.sortBy]: query.order },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: ORDER_LIST_INCLUDE,
    }),
    prisma.order.count({ where }),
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

export async function getOrderById(id: number) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: ORDER_DETAIL_INCLUDE,
  });

  if (!order) {
    throw new AppError(404, "NOT_FOUND", "Pesanan tidak ditemukan");
  }

  return order;
}

// R2 titik ke-1: cek keberadaan, status aktif, dan kedaluwarsa dari DB, lalu hitung unitPrice & totalAmount di backend.
async function validateAndPriceItems(items: OrderBodyInput["items"], now: Date) {
  const productIds = items.map((item) => item.productId);
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, price: true, isActive: true, expiryDate: true },
  });

  const productById = new Map(products.map((prod) => [prod.id, prod]));
  const pricedItems: { productId: number; quantity: number; unitPrice: number }[] = [];
  let totalAmount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const prod = productById.get(item.productId);

    if (!prod) {
      throw new AppError(400, "VALIDATION_ERROR", "Produk yang dipilih tidak ditemukan", [
        { field: `items.${i}.productId`, message: `Produk dengan ID ${item.productId} tidak ditemukan` },
      ]);
    }

    if (!prod.isActive) {
      throw new AppError(422, "PRODUCT_INACTIVE", `Produk ${prod.name} sedang nonaktif`);
    }

    if (prod.expiryDate !== null && prod.expiryDate < now) {
      throw new AppError(422, "PRODUCT_EXPIRED", `Produk ${prod.name} sudah kedaluwarsa`);
    }

    pricedItems.push({
      productId: prod.id,
      quantity: item.quantity,
      unitPrice: prod.price,
    });
    totalAmount += item.quantity * prod.price;
  }

  return { pricedItems, totalAmount };
}

function formatDateSegmentUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

async function generateOrderNo(now: Date, attemptOffset = 0): Promise<string> {
  const prefix = `NF-${formatDateSegmentUtc(now)}-`;
  const latest = await prisma.order.findFirst({
    where: { orderNo: { startsWith: prefix } },
    orderBy: { orderNo: "desc" },
    select: { orderNo: true },
  });

  const lastSeq = latest ? Number(latest.orderNo.slice(prefix.length)) : 0;
  const nextSeq = (Number.isFinite(lastSeq) ? lastSeq : 0) + 1 + attemptOffset;
  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

export async function createOrder(input: OrderBodyInput) {
  const now = new Date();
  const { pricedItems, totalAmount } = await validateAndPriceItems(input.items, now);

  // Retry singkat mencegah bentrok P2002 pada orderNo apabila dua POST /orders masuk bersamaan.
  for (let attempt = 0; attempt < 3; attempt++) {
    const orderNo = await generateOrderNo(now, attempt);
    try {
      return await prisma.order.create({
        data: {
          orderNo,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          address: input.address,
          note: input.note ?? null,
          status: "PENDING",
          totalAmount,
          items: {
            create: pricedItems,
          },
        },
        include: ORDER_DETAIL_INCLUDE,
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && attempt < 2) {
        continue;
      }
      throw err;
    }
  }

  throw new AppError(409, "DUPLICATE_ENTRY", "Gagal menghasilkan nomor pesanan unik, silakan coba lagi");
}

export async function updateOrder(orderId: number, input: OrderBodyInput) {
  const now = new Date();
  const { pricedItems, totalAmount } = await validateAndPriceItems(input.items, now);

  return prisma.$transaction(async (tx) => {
    // Hanya pesanan berstatus PENDING yang boleh diubah (R1 + R3 klaim atomik).
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: "PENDING" },
      data: {
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        address: input.address,
        note: input.note ?? null,
        totalAmount,
      },
    });

    if (claimed.count === 0) {
      const existing = await tx.order.findUnique({
        where: { id: orderId },
        select: { status: true },
      });
      if (!existing) {
        throw new AppError(404, "NOT_FOUND", "Pesanan tidak ditemukan");
      }
      throw new AppError(
        409,
        "INVALID_TRANSITION",
        `Pesanan berstatus ${existing.status} tidak dapat diubah`,
      );
    }

    await tx.orderItem.deleteMany({ where: { orderId } });
    await tx.orderItem.createMany({
      data: pricedItems.map((item) => ({
        orderId,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    });

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
  }, TX_OPTIONS);
}

export async function deleteOrder(orderId: number) {
  // Hapus atomik bersyarat: hanya pesanan PENDING yang dapat dihapus (OrderItem ikut terhapus cascade).
  const deleted = await prisma.order.deleteMany({
    where: { id: orderId, status: "PENDING" },
  });

  if (deleted.count === 0) {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Pesanan tidak ditemukan");
    }
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      `Pesanan berstatus ${existing.status} tidak dapat dihapus`,
    );
  }
}

async function throwTransitionFailure(
  tx: Prisma.TransactionClient,
  orderId: number,
  actionLabel: string,
): Promise<never> {
  const existing = await tx.order.findUnique({
    where: { id: orderId },
    select: { status: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Pesanan tidak ditemukan");
  }
  throw new AppError(
    409,
    "INVALID_TRANSITION",
    `Pesanan berstatus ${existing.status} tidak dapat ${actionLabel}`,
  );
}

export async function confirmOrder(orderId: number) {
  const allowedFrom = getAllowedFromStatuses("CONFIRMED");

  return prisma.$transaction(async (tx) => {
    const now = new Date();

    // R1 + R3: klaim status atomik memakai updateMany agar dua permintaan serentak tidak pernah lolos bersamaan.
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: { in: allowedFrom } },
      data: { status: "CONFIRMED", confirmedAt: now },
    });

    if (claimed.count === 0) {
      return throwTransitionFailure(tx, orderId, "dikonfirmasi");
    }

    const orderMeta = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { orderNo: true },
    });

    // Urutkan berdasarkan productId agar penguncian baris produk konsisten dan mencegah deadlock antar transaksi.
    const items = await tx.orderItem.findMany({
      where: { orderId },
      orderBy: { productId: "asc" },
      include: { product: { select: { name: true } } },
    });

    for (const item of items) {
      // R2 titik ke-2: periksa aktif, belum kedaluwarsa, dan stok TERSIMPAN cukup sekaligus potong dalam satu query.
      const updated = await tx.product.updateMany({
        where: {
          id: item.productId,
          isActive: true,
          stock: { gte: item.quantity },
          OR: [{ expiryDate: null }, { expiryDate: { gte: now } }],
        },
        data: { stock: { decrement: item.quantity } },
      });

      if (updated.count === 0) {
        // Baca detail produk untuk error 422 spesifik; melempar AppError di dalam transaksi memicu rollback penuh.
        const prod = await tx.product.findUnique({
          where: { id: item.productId },
          select: { name: true, isActive: true, expiryDate: true },
        });
        if (!prod || !prod.isActive) {
          throw new AppError(422, "PRODUCT_INACTIVE", `Produk ${item.product.name} sudah nonaktif`);
        }
        if (prod.expiryDate !== null && prod.expiryDate < now) {
          throw new AppError(422, "PRODUCT_EXPIRED", `Produk ${prod.name} sudah kedaluwarsa`);
        }
        throw new AppError(422, "INSUFFICIENT_STOCK", `Stok ${prod.name} tidak mencukupi`);
      }

      const { stock } = await tx.product.findUniqueOrThrow({
        where: { id: item.productId },
        select: { stock: true },
      });

      await tx.stockLog.create({
        data: {
          productId: item.productId,
          orderId,
          type: "ORDER_CONFIRMED",
          quantityChange: -item.quantity,
          stockAfter: stock,
          note: `Konfirmasi pesanan ${orderMeta.orderNo}`,
        },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
  }, TX_OPTIONS);
}

export async function cancelOrder(orderId: number) {
  const allowedFrom = getAllowedFromStatuses("CANCELLED");

  return prisma.$transaction(async (tx) => {
    const now = new Date();

    // R1 + R3: hanya pesanan CONFIRMED yang bisa dibatalkan dengan pengembalian stok atomik.
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: { in: allowedFrom } },
      data: { status: "CANCELLED", cancelledAt: now },
    });

    if (claimed.count === 0) {
      return throwTransitionFailure(tx, orderId, "dibatalkan");
    }

    const orderMeta = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { orderNo: true },
    });

    const items = await tx.orderItem.findMany({
      where: { orderId },
      orderBy: { productId: "asc" },
    });

    for (const item of items) {
      const updatedProd = await tx.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
        select: { stock: true },
      });

      await tx.stockLog.create({
        data: {
          productId: item.productId,
          orderId,
          type: "ORDER_CANCELLED",
          quantityChange: item.quantity,
          stockAfter: updatedProd.stock,
          note: `Pembatalan pesanan ${orderMeta.orderNo}`,
        },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
  }, TX_OPTIONS);
}

async function transitionSimpleStatus(
  orderId: number,
  targetStatus: OrderStatus,
  actionLabel: string,
  extraData: Prisma.OrderUpdateManyMutationInput,
) {
  const allowedFrom = getAllowedFromStatuses(targetStatus);

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: { in: allowedFrom } },
      data: {
        status: targetStatus,
        ...extraData,
      },
    });

    if (claimed.count === 0) {
      return throwTransitionFailure(tx, orderId, actionLabel);
    }

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
  }, TX_OPTIONS);
}

export async function rejectOrder(orderId: number, reason: string) {
  return transitionSimpleStatus(orderId, "REJECTED", "ditolak", {
    rejectReason: reason,
    rejectedAt: new Date(),
  });
}

export async function shipOrder(orderId: number) {
  return transitionSimpleStatus(orderId, "SHIPPED", "dikirim", {
    shippedAt: new Date(),
  });
}

export async function completeOrder(orderId: number) {
  return transitionSimpleStatus(orderId, "COMPLETED", "diselesaikan", {
    completedAt: new Date(),
  });
}
