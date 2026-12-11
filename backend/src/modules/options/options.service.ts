import type { OrderStatus } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: "PENDING", label: "Menunggu" },
  { value: "CONFIRMED", label: "Dikonfirmasi" },
  { value: "SHIPPED", label: "Dikirim" },
  { value: "COMPLETED", label: "Selesai" },
  { value: "REJECTED", label: "Ditolak" },
  { value: "CANCELLED", label: "Dibatalkan" },
];

export async function getCategoryOptions() {
  const categories = await prisma.category.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return categories.map((cat) => ({
    value: cat.id,
    label: cat.name,
  }));
}

export async function getProductOptions(activeOnly?: boolean) {
  const now = new Date();
  const products = await prisma.product.findMany({
    where: activeOnly ? { isActive: true } : undefined,
    select: {
      id: true,
      sku: true,
      name: true,
      price: true,
      stock: true,
      unit: true,
      isActive: true,
      expiryDate: true,
    },
    orderBy: { name: "asc" },
  });

  return products.map((prod) => ({
    value: prod.id,
    label: `${prod.name} (${prod.sku})`,
    price: prod.price,
    stock: prod.stock,
    unit: prod.unit,
    isActive: prod.isActive,
    isExpired: prod.expiryDate !== null && prod.expiryDate < now,
  }));
}

export function getOrderStatusOptions() {
  return ORDER_STATUS_OPTIONS;
}
