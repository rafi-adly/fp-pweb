import type { OrderStatus } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { getOrderStatusOptions } from "../options/options.service";
import type { OrderFilterQuery } from "../orders/orders.schema";
import { buildOrderWhere } from "../orders/orders.service";

const LOW_STOCK_THRESHOLD = 10;
const EXPIRING_SOON_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const REVENUE_STATUSES = new Set<OrderStatus>(["CONFIRMED", "SHIPPED", "COMPLETED"]);

export async function getDashboardSummary(filter: OrderFilterQuery) {
  // Memakai buildOrderWhere() yang SAMA dengan GET /orders agar rekap dashboard
  // selalu cocok persis dengan daftar pesanan atas seluruh data terfilter (uji T4).
  const where = buildOrderWhere(filter);
  const now = new Date();
  const expiringCutoff = new Date(now.getTime() + EXPIRING_SOON_DAYS * MS_PER_DAY);

  const [groupedByStatus, totalAgg, matchedItems, lowStock, expiringProducts] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.order.aggregate({
      where,
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.orderItem.findMany({
      where: { order: where },
      select: {
        quantity: true,
        unitPrice: true,
        product: {
          select: {
            category: {
              select: { id: true, name: true },
            },
          },
        },
      },
    }),
    prisma.product.findMany({
      where: { isActive: true, stock: { lte: LOW_STOCK_THRESHOLD } },
      select: {
        id: true,
        sku: true,
        name: true,
        stock: true,
        unit: true,
        category: { select: { id: true, name: true } },
      },
      orderBy: [{ stock: "asc" }, { name: "asc" }],
      take: 10,
    }),
    prisma.product.findMany({
      where: {
        isActive: true,
        expiryDate: { not: null, lte: expiringCutoff },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        stock: true,
        unit: true,
        expiryDate: true,
      },
      orderBy: [{ expiryDate: "asc" }, { name: "asc" }],
      take: 10,
    }),
  ]);

  // Lengkapi seluruh 6 status dari enum agar status bernilai 0 tetap tampil di kartu dashboard.
  const statusMap = new Map(
    groupedByStatus.map((row) => [
      row.status,
      { count: row._count._all, amount: row._sum.totalAmount ?? 0 },
    ]),
  );

  const byStatus = getOrderStatusOptions().map((opt) => {
    const agg = statusMap.get(opt.value);
    return {
      status: opt.value,
      label: opt.label,
      count: agg?.count ?? 0,
      amount: agg?.amount ?? 0,
    };
  });

  // Omzet bersih (CONFIRMED + SHIPPED + COMPLETED) dihitung dari byStatus agar hemat query dan konsisten.
  const confirmedRevenue = byStatus
    .filter((row) => REVENUE_STATUSES.has(row.status))
    .reduce((sum, row) => sum + row.amount, 0);

  // Rekap penjualan per kategori dijumlahkan di JS dari seluruh item pesanan yang cocok filter.
  const categoryMap = new Map<
    number,
    { categoryId: number; name: string; quantity: number; amount: number }
  >();

  for (const item of matchedItems) {
    const category = item.product.category;
    const subtotal = item.quantity * item.unitPrice;
    const current = categoryMap.get(category.id);
    if (current) {
      current.quantity += item.quantity;
      current.amount += subtotal;
    } else {
      categoryMap.set(category.id, {
        categoryId: category.id,
        name: category.name,
        quantity: item.quantity,
        amount: subtotal,
      });
    }
  }

  const byCategory = Array.from(categoryMap.values()).sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
  );

  const expiringSoon = expiringProducts.map((prod) => ({
    ...prod,
    isExpired: prod.expiryDate !== null && prod.expiryDate < now,
  }));

  return {
    totalOrders: totalAgg._count._all,
    totalAmount: totalAgg._sum.totalAmount ?? 0,
    confirmedRevenue,
    byStatus,
    byCategory,
    lowStock,
    expiringSoon,
    generatedAt: now.toISOString(),
  };
}
