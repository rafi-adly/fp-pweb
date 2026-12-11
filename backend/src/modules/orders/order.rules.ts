import type { OrderStatus } from "../../generated/prisma/client";

// R1: Satu-satunya sumber kebenaran perpindahan status pesanan.
// Tidak ada endpoint "ubah status bebas"; seluruh transisi harus terdaftar di peta ini.
export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "REJECTED"],
  CONFIRMED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["COMPLETED"],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

// Mengembalikan seluruh status asal yang sah untuk berpindah ke status tujuan,
// dipakai langsung pada klausa `where` update bersyarat atomik di orders.service.ts.
export function getAllowedFromStatuses(target: OrderStatus): OrderStatus[] {
  return (Object.keys(ALLOWED_TRANSITIONS) as OrderStatus[]).filter((from) =>
    ALLOWED_TRANSITIONS[from].includes(target),
  );
}
