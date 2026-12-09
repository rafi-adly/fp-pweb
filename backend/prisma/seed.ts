import type { OrderStatus, StockLogType } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

type CategorySeed = {
  name: string;
  description: string;
};

type ProductSeed = {
  sku: string;
  name: string;
  categoryName: string;
  price: number;
  initialStock: number;
  unit: string;
  expiryDaysOffset: number | null;
  isActive: boolean;
};

type OrderSeed = {
  orderNo: string;
  customerName: string;
  customerPhone: string;
  address: string;
  note?: string;
  status: OrderStatus;
  rejectReason?: string;
  daysAgo: number;
  items: { sku: string; quantity: number }[];
};

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function startOfTodayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addDays(base: Date, days: number, extraHours = 0): Date {
  return new Date(base.getTime() + days * MS_PER_DAY + extraHours * MS_PER_HOUR);
}

const CATEGORIES: CategorySeed[] = [
  {
    name: "Nugget & Olahan Ayam",
    description: "Produk beku berbahan dasar daging ayam seperti nugget, karage, dan katsu.",
  },
  {
    name: "Sosis & Bakso",
    description: "Berbagai pilihan sosis sapi, bratwurst, dan bakso beku siap olah.",
  },
  {
    name: "Dimsum & Camilan Beku",
    description: "Dimsum, siomay, cireng, dan risol beku untuk camilan keluarga.",
  },
  {
    name: "Seafood Beku",
    description: "Olahan dan bahan laut beku segar seperti udang kupas, fish ball, dan cumi ring.",
  },
  {
    name: "Kentang & Sayur Beku",
    description: "Kentang goreng shoestring dan sayuran campur beku praktis.",
  },
];

const PRODUCTS: ProductSeed[] = [
  {
    sku: "NF-NUG-001",
    name: "Nugget Ayam Crispy 500g",
    categoryName: "Nugget & Olahan Ayam",
    price: 35000,
    initialStock: 45,
    unit: "pack",
    expiryDaysOffset: 90,
    isActive: true,
  },
  {
    sku: "NF-NUG-002",
    name: "Chicken Karage 500g",
    categoryName: "Nugget & Olahan Ayam",
    price: 42000,
    initialStock: 30,
    unit: "pack",
    expiryDaysOffset: 75,
    isActive: true,
  },
  {
    sku: "NF-NUG-003",
    name: "Spicy Wing 500g",
    categoryName: "Nugget & Olahan Ayam",
    price: 46000,
    initialStock: 14,
    unit: "pack",
    expiryDaysOffset: 60,
    isActive: true,
  },
  {
    sku: "NF-NUG-004",
    name: "Katsu Ayam 450g",
    categoryName: "Nugget & Olahan Ayam",
    price: 38000,
    initialStock: 10,
    unit: "pack",
    expiryDaysOffset: 45,
    isActive: false, // Produk nonaktif untuk pengujian filter & aturan R2
  },
  {
    sku: "NF-SOS-001",
    name: "Sosis Sapi Premium 500g",
    categoryName: "Sosis & Bakso",
    price: 48000,
    initialStock: 40,
    unit: "pack",
    expiryDaysOffset: 80,
    isActive: true,
  },
  {
    sku: "NF-SOS-002",
    name: "Sosis Bratwurst Keju 360g",
    categoryName: "Sosis & Bakso",
    price: 44000,
    initialStock: 12,
    unit: "pack",
    expiryDaysOffset: 50,
    isActive: true,
  },
  {
    sku: "NF-SOS-003",
    name: "Bakso Sapi Mini 500g",
    categoryName: "Sosis & Bakso",
    price: 36000,
    initialStock: 0, // Stok 0 (habis) untuk pengujian stockLevel=out & skenario T2
    unit: "pack",
    expiryDaysOffset: 65,
    isActive: true,
  },
  {
    sku: "NF-DIM-001",
    name: "Dimsum Ayam Udang 15pcs",
    categoryName: "Dimsum & Camilan Beku",
    price: 39000,
    initialStock: 25,
    unit: "box",
    expiryDaysOffset: 5, // Hampir kedaluwarsa (<= 14 hari)
    isActive: true,
  },
  {
    sku: "NF-DIM-002",
    name: "Siomay Ikan 500g",
    categoryName: "Dimsum & Camilan Beku",
    price: 34000,
    initialStock: 20,
    unit: "pack",
    expiryDaysOffset: 10, // Hampir kedaluwarsa (<= 14 hari)
    isActive: true,
  },
  {
    sku: "NF-DIM-003",
    name: "Cireng Rujak 20pcs",
    categoryName: "Dimsum & Camilan Beku",
    price: 22000,
    initialStock: 12,
    unit: "pack",
    expiryDaysOffset: 40,
    isActive: true,
  },
  {
    sku: "NF-DIM-004",
    name: "Risol Mayo Frozen 10pcs",
    categoryName: "Dimsum & Camilan Beku",
    price: 28000,
    initialStock: 8,
    unit: "box",
    expiryDaysOffset: -3, // Sudah kedaluwarsa untuk pengujian flag isExpired & PRODUCT_EXPIRED
    isActive: true,
  },
  {
    sku: "NF-SEA-001",
    name: "Udang Kupas Beku 500g",
    categoryName: "Seafood Beku",
    price: 65000,
    initialStock: 24,
    unit: "pack",
    expiryDaysOffset: 55,
    isActive: true,
  },
  {
    sku: "NF-SEA-002",
    name: "Fish Ball 500g",
    categoryName: "Seafood Beku",
    price: 32000,
    initialStock: 18,
    unit: "pack",
    expiryDaysOffset: 70,
    isActive: true,
  },
  {
    sku: "NF-SEA-003",
    name: "Cumi Ring Frozen 500g",
    categoryName: "Seafood Beku",
    price: 58000,
    initialStock: 0, // Stok 0 (habis)
    unit: "pack",
    expiryDaysOffset: 35,
    isActive: true,
  },
  {
    sku: "NF-KNT-001",
    name: "Kentang Shoestring 1kg",
    categoryName: "Kentang & Sayur Beku",
    price: 37000,
    initialStock: 35,
    unit: "pack",
    expiryDaysOffset: 120,
    isActive: true,
  },
  {
    sku: "NF-KNT-002",
    name: "Mixed Vegetables 500g",
    categoryName: "Kentang & Sayur Beku",
    price: 24000,
    initialStock: 22,
    unit: "pack",
    expiryDaysOffset: 12, // Hampir kedaluwarsa (<= 14 hari)
    isActive: true,
  },
];

// 28 pesanan deterministik tersebar di semua 6 status (urut kronologis dari lama ke baru).
const ORDERS: OrderSeed[] = [
  // COMPLETED (6 pesanan)
  {
    orderNo: "NF-20261201-0001",
    customerName: "Rina Wulandari",
    customerPhone: "081234560001",
    address: "Jl. Keputih Tegal No. 12, Sukolilo, Surabaya",
    note: "Kirim pagi sebelum jam 10",
    status: "COMPLETED",
    daysAgo: 10,
    items: [
      { sku: "NF-NUG-001", quantity: 3 },
      { sku: "NF-SOS-001", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261201-0002",
    customerName: "Budi Santoso",
    customerPhone: "081234560002",
    address: "Jl. Gebang Lor No. 45, Sukolilo, Surabaya",
    status: "COMPLETED",
    daysAgo: 10,
    items: [
      { sku: "NF-DIM-001", quantity: 2 },
      { sku: "NF-KNT-001", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261202-0003",
    customerName: "Siti Aminah",
    customerPhone: "081234560003",
    address: "Jl. Mulyosari Tengah No. 8, Mulyorejo, Surabaya",
    status: "COMPLETED",
    daysAgo: 9,
    items: [
      { sku: "NF-SEA-001", quantity: 2 },
      { sku: "NF-KNT-002", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261202-0004",
    customerName: "Agus Pratama",
    customerPhone: "081234560004",
    address: "Perum ITS Blok C-14, Sukolilo, Surabaya",
    note: "Sertakan kantong es",
    status: "COMPLETED",
    daysAgo: 9,
    items: [
      { sku: "NF-NUG-002", quantity: 3 },
      { sku: "NF-SOS-002", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261203-0005",
    customerName: "Dewi Kartika",
    customerPhone: "081234560005",
    address: "Jl. Kertajaya Indah Timur IX No. 5, Surabaya",
    status: "COMPLETED",
    daysAgo: 8,
    items: [
      { sku: "NF-NUG-003", quantity: 2 },
      { sku: "NF-DIM-002", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261203-0006",
    customerName: "Hendra Wijaya",
    customerPhone: "081234560006",
    address: "Jl. Dharmahusada Indah Barat No. 21, Surabaya",
    status: "COMPLETED",
    daysAgo: 8,
    items: [
      { sku: "NF-SEA-002", quantity: 2 },
      { sku: "NF-DIM-003", quantity: 2 },
    ],
  },

  // CANCELLED (2 pesanan — stok dipotong saat CONFIRMED lalu dikembalikan saat CANCELLED)
  {
    orderNo: "NF-20261204-0007",
    customerName: "Lestari Putri",
    customerPhone: "081234560007",
    address: "Jl. Manyar Kertoarjo V No. 18, Surabaya",
    note: "Pelanggan membatalkan sebelum kurir berangkat",
    status: "CANCELLED",
    daysAgo: 7,
    items: [
      { sku: "NF-NUG-001", quantity: 2 },
      { sku: "NF-KNT-001", quantity: 1 },
    ],
  },
  {
    orderNo: "NF-20261204-0008",
    customerName: "Fajar Nugroho",
    customerPhone: "081234560008",
    address: "Jl. Arief Rahman Hakim No. 99, Surabaya",
    note: "Jadwal kirim tidak cocok",
    status: "CANCELLED",
    daysAgo: 7,
    items: [
      { sku: "NF-SOS-001", quantity: 3 },
      { sku: "NF-DIM-001", quantity: 2 },
    ],
  },

  // REJECTED (3 pesanan — stok tidak pernah dipotong, alasan wajib)
  {
    orderNo: "NF-20261204-0009",
    customerName: "Yusuf Hakim",
    customerPhone: "081234560009",
    address: "Jl. Raya Rungkut Madya No. 33, Surabaya",
    status: "REJECTED",
    rejectReason: "Alamat pengiriman di luar jangkauan kurir beku hari ini",
    daysAgo: 6,
    items: [
      { sku: "NF-NUG-001", quantity: 2 },
      { sku: "NF-SOS-001", quantity: 1 },
    ],
  },
  {
    orderNo: "NF-20261205-0010",
    customerName: "Nadia Rahmawati",
    customerPhone: "081234560010",
    address: "Jl. Ngagel Jaya Selatan No. 17, Surabaya",
    status: "REJECTED",
    rejectReason: "Stok Bakso Sapi Mini sedang habis di freezer",
    daysAgo: 6,
    items: [{ sku: "NF-SOS-003", quantity: 3 }],
  },
  {
    orderNo: "NF-20261205-0011",
    customerName: "Dimas Saputra",
    customerPhone: "081234560011",
    address: "Jl. Klampis Jaya No. 62, Surabaya",
    status: "REJECTED",
    rejectReason: "Pelanggan tidak merespons konfirmasi alamat via WhatsApp",
    daysAgo: 5,
    items: [{ sku: "NF-KNT-001", quantity: 4 }],
  },

  // SHIPPED (5 pesanan)
  {
    orderNo: "NF-20261205-0012",
    customerName: "Tania Kusuma",
    customerPhone: "081234560012",
    address: "Jl. Sutorejo Prima Selatan No. 3, Surabaya",
    status: "SHIPPED",
    daysAgo: 5,
    items: [
      { sku: "NF-NUG-001", quantity: 4 },
      { sku: "NF-KNT-001", quantity: 3 },
    ],
  },
  {
    orderNo: "NF-20261206-0013",
    customerName: "Rizky Ramadhan",
    customerPhone: "081234560013",
    address: "Jl. Medokan Asri Barat No. 27, Surabaya",
    status: "SHIPPED",
    daysAgo: 4,
    items: [
      { sku: "NF-SOS-001", quantity: 3 },
      { sku: "NF-NUG-003", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261206-0014",
    customerName: "Indah Permata",
    customerPhone: "081234560014",
    address: "Jl. Merr Kalijudan No. 50, Surabaya",
    status: "SHIPPED",
    daysAgo: 4,
    items: [
      { sku: "NF-DIM-001", quantity: 3 },
      { sku: "NF-DIM-002", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261206-0015",
    customerName: "Arif Hidayat",
    customerPhone: "081234560015",
    address: "Jl. Semolowaru Elok Blok G-9, Surabaya",
    status: "SHIPPED",
    daysAgo: 4,
    items: [
      { sku: "NF-SEA-001", quantity: 2 },
      { sku: "NF-SEA-002", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261207-0016",
    customerName: "Wulan Sari",
    customerPhone: "081234560016",
    address: "Jl. Gubeng Kertajaya VII No. 11, Surabaya",
    status: "SHIPPED",
    daysAgo: 3,
    items: [
      { sku: "NF-NUG-002", quantity: 2 },
      { sku: "NF-SOS-002", quantity: 2 },
      { sku: "NF-KNT-002", quantity: 2 },
    ],
  },

  // CONFIRMED (6 pesanan)
  {
    orderNo: "NF-20261207-0017",
    customerName: "Eko Prasetyo",
    customerPhone: "081234560017",
    address: "Jl. Pucang Anom Timur No. 29, Surabaya",
    status: "CONFIRMED",
    daysAgo: 3,
    items: [
      { sku: "NF-NUG-001", quantity: 3 },
      { sku: "NF-SOS-001", quantity: 3 },
    ],
  },
  {
    orderNo: "NF-20261207-0018",
    customerName: "Maya Anggraini",
    customerPhone: "081234560018",
    address: "Jl. Bratang Binangun No. 14, Surabaya",
    status: "CONFIRMED",
    daysAgo: 3,
    items: [
      { sku: "NF-DIM-003", quantity: 2 },
      { sku: "NF-KNT-001", quantity: 3 },
    ],
  },
  {
    orderNo: "NF-20261208-0019",
    customerName: "Gilang Mahendra",
    customerPhone: "081234560019",
    address: "Jl. Tenggilis Mejoyo Blok KA-4, Surabaya",
    status: "CONFIRMED",
    daysAgo: 2,
    items: [
      { sku: "NF-NUG-003", quantity: 3 },
      { sku: "NF-SOS-002", quantity: 3 },
    ],
  },
  {
    orderNo: "NF-20261208-0020",
    customerName: "Putri Maharani",
    customerPhone: "081234560020",
    address: "Jl. Jemursari Selatan IV No. 19, Surabaya",
    status: "CONFIRMED",
    daysAgo: 2,
    items: [
      { sku: "NF-SEA-001", quantity: 3 },
      { sku: "NF-KNT-002", quantity: 3 },
    ],
  },
  {
    orderNo: "NF-20261208-0021",
    customerName: "Bagus Setiawan",
    customerPhone: "081234560021",
    address: "Jl. Wonorejo Permai Timur No. 7, Surabaya",
    status: "CONFIRMED",
    daysAgo: 2,
    items: [
      { sku: "NF-NUG-001", quantity: 5 },
      { sku: "NF-NUG-002", quantity: 4 },
      { sku: "NF-DIM-001", quantity: 3 },
    ],
  },
  {
    orderNo: "NF-20261208-0022",
    customerName: "Ayu Lestari",
    customerPhone: "081234560022",
    address: "Jl. Kutisari Indah Utara No. 32, Surabaya",
    status: "CONFIRMED",
    daysAgo: 1,
    items: [
      { sku: "NF-SOS-001", quantity: 4 },
      { sku: "NF-DIM-002", quantity: 2 },
      { sku: "NF-DIM-003", quantity: 2 },
      { sku: "NF-SEA-002", quantity: 2 },
      { sku: "NF-KNT-001", quantity: 4 },
    ],
  },

  // PENDING (6 pesanan — stok belum dipotong, siap didemokan/dikonfirmasi)
  {
    orderNo: "NF-20261209-0023",
    customerName: "Dina Oktaviani",
    customerPhone: "081234560023",
    address: "Jl. Keputih Perintis No. 20, Sukolilo, Surabaya",
    note: "Pesanan contoh skenario T1 (2 Nugget + 1 Sosis)",
    status: "PENDING",
    daysAgo: 1,
    items: [
      { sku: "NF-NUG-001", quantity: 2 },
      { sku: "NF-SOS-001", quantity: 1 },
    ],
  },
  {
    orderNo: "NF-20261209-0024",
    customerName: "Reza Pahlevi",
    customerPhone: "081234560024",
    address: "Jl. Gebang Kidul No. 16, Sukolilo, Surabaya",
    note: "Minta kirim sore",
    status: "PENDING",
    daysAgo: 1,
    items: [
      { sku: "NF-NUG-002", quantity: 2 },
      { sku: "NF-KNT-001", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261209-0025",
    customerName: "Salsa Nabila",
    customerPhone: "081234560025",
    address: "Jl. Mulyosari Utara No. 41, Surabaya",
    status: "PENDING",
    daysAgo: 1,
    items: [
      { sku: "NF-DIM-001", quantity: 2 },
      { sku: "NF-SEA-001", quantity: 1 },
    ],
  },
  {
    orderNo: "NF-20261209-0026",
    customerName: "Ilham Kurniawan",
    customerPhone: "081234560026",
    address: "Jl. Dharmahusada Utara No. 88, Surabaya",
    status: "PENDING",
    daysAgo: 0,
    items: [
      { sku: "NF-SOS-002", quantity: 2 },
      { sku: "NF-DIM-003", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261209-0027",
    customerName: "Fitri Handayani",
    customerPhone: "081234560027",
    address: "Jl. Raya Kertajaya No. 105, Surabaya",
    status: "PENDING",
    daysAgo: 0,
    items: [
      { sku: "NF-NUG-003", quantity: 2 },
      { sku: "NF-KNT-002", quantity: 2 },
    ],
  },
  {
    orderNo: "NF-20261209-0028",
    customerName: "Kevin Wijaya",
    customerPhone: "081234560028",
    address: "Jl. Sutorejo Indah Blok B-6, Surabaya",
    status: "PENDING",
    daysAgo: 0,
    items: [
      { sku: "NF-NUG-001", quantity: 3 },
      { sku: "NF-SEA-002", quantity: 2 },
    ],
  },
];

async function main() {
  const todayUtc = startOfTodayUtc();
  const initialStockTimestamp = addDays(todayUtc, -14, 8);

  await prisma.$transaction(
    async (tx) => {
      // Idempoten: hapus data lama mengikuti urutan foreign key (anak -> induk).
      await tx.stockLog.deleteMany();
      await tx.orderItem.deleteMany();
      await tx.order.deleteMany();
      await tx.product.deleteMany();
      await tx.category.deleteMany();

      // 1. Buat kategori dan simpan peta nama -> id.
      const categoryByName = new Map<string, number>();
      for (const cat of CATEGORIES) {
        const created = await tx.category.create({ data: cat });
        categoryByName.set(created.name, created.id);
      }

      // 2. Buat produk dengan stok awal, lalu catat StockLog MANUAL_ADJUSTMENT untuk stok awal > 0.
      const productBySku = new Map<
        string,
        { id: number; price: number; runningStock: number }
      >();
      const stockLogsToCreate: {
        productId: number;
        orderId: number | null;
        type: StockLogType;
        quantityChange: number;
        stockAfter: number;
        note: string | null;
        createdAt: Date;
      }[] = [];

      for (const prod of PRODUCTS) {
        const categoryId = categoryByName.get(prod.categoryName);
        if (!categoryId) {
          throw new Error(`Kategori tidak ditemukan untuk SKU ${prod.sku}`);
        }

        const created = await tx.product.create({
          data: {
            sku: prod.sku,
            name: prod.name,
            categoryId,
            price: prod.price,
            stock: prod.initialStock,
            unit: prod.unit,
            expiryDate:
              prod.expiryDaysOffset !== null
                ? addDays(todayUtc, prod.expiryDaysOffset)
                : null,
            isActive: prod.isActive,
          },
        });

        productBySku.set(prod.sku, {
          id: created.id,
          price: created.price,
          runningStock: prod.initialStock,
        });

        if (prod.initialStock > 0) {
          stockLogsToCreate.push({
            productId: created.id,
            orderId: null,
            type: "MANUAL_ADJUSTMENT",
            quantityChange: prod.initialStock,
            stockAfter: prod.initialStock,
            note: "Stok awal produk",
            createdAt: initialStockTimestamp,
          });
        }
      }

      // 3. Buat pesanan, rincian OrderItem, dan hitung perubahan stok serta StockLog secara konsisten.
      for (let i = 0; i < ORDERS.length; i++) {
        const ord = ORDERS[i];
        const createdAt = addDays(todayUtc, -ord.daysAgo, 9 + (i % 6));
        const confirmedAt =
          ord.status === "CONFIRMED" ||
          ord.status === "SHIPPED" ||
          ord.status === "COMPLETED" ||
          ord.status === "CANCELLED"
            ? new Date(createdAt.getTime() + 1 * MS_PER_HOUR)
            : null;
        const shippedAt =
          ord.status === "SHIPPED" || ord.status === "COMPLETED"
            ? new Date(createdAt.getTime() + 3 * MS_PER_HOUR)
            : null;
        const completedAt =
          ord.status === "COMPLETED"
            ? new Date(createdAt.getTime() + 6 * MS_PER_HOUR)
            : null;
        const cancelledAt =
          ord.status === "CANCELLED"
            ? new Date(createdAt.getTime() + 2 * MS_PER_HOUR)
            : null;
        const rejectedAt =
          ord.status === "REJECTED"
            ? new Date(createdAt.getTime() + 1 * MS_PER_HOUR)
            : null;

        const orderItemsData = ord.items.map((item) => {
          const prod = productBySku.get(item.sku);
          if (!prod) {
            throw new Error(`Produk ${item.sku} tidak ditemukan untuk pesanan ${ord.orderNo}`);
          }
          return {
            productId: prod.id,
            quantity: item.quantity,
            unitPrice: prod.price,
          };
        });

        const totalAmount = orderItemsData.reduce(
          (sum, item) => sum + item.quantity * item.unitPrice,
          0,
        );

        const createdOrder = await tx.order.create({
          data: {
            orderNo: ord.orderNo,
            customerName: ord.customerName,
            customerPhone: ord.customerPhone,
            address: ord.address,
            note: ord.note ?? null,
            status: ord.status,
            totalAmount,
            rejectReason: ord.rejectReason ?? null,
            createdAt,
            confirmedAt,
            shippedAt,
            completedAt,
            cancelledAt,
            rejectedAt,
            items: {
              create: orderItemsData,
            },
          },
        });

        const deductsStock =
          ord.status === "CONFIRMED" ||
          ord.status === "SHIPPED" ||
          ord.status === "COMPLETED";

        if (deductsStock && confirmedAt) {
          for (const item of ord.items) {
            const prod = productBySku.get(item.sku)!;
            prod.runningStock -= item.quantity;
            if (prod.runningStock < 0) {
              throw new Error(
                `Stok seed menjadi negatif untuk ${item.sku} saat memproses ${ord.orderNo}`,
              );
            }
            stockLogsToCreate.push({
              productId: prod.id,
              orderId: createdOrder.id,
              type: "ORDER_CONFIRMED",
              quantityChange: -item.quantity,
              stockAfter: prod.runningStock,
              note: `Konfirmasi pesanan ${ord.orderNo}`,
              createdAt: confirmedAt,
            });
          }
        } else if (ord.status === "CANCELLED" && confirmedAt && cancelledAt) {
          // Pesanan CANCELLED sempat dipotong saat CONFIRMED lalu dikembalikan penuh saat dibatalkan.
          for (const item of ord.items) {
            const prod = productBySku.get(item.sku)!;
            prod.runningStock -= item.quantity;
            if (prod.runningStock < 0) {
              throw new Error(
                `Stok seed menjadi negatif untuk ${item.sku} saat memproses ${ord.orderNo}`,
              );
            }
            stockLogsToCreate.push({
              productId: prod.id,
              orderId: createdOrder.id,
              type: "ORDER_CONFIRMED",
              quantityChange: -item.quantity,
              stockAfter: prod.runningStock,
              note: `Konfirmasi pesanan ${ord.orderNo}`,
              createdAt: confirmedAt,
            });

            prod.runningStock += item.quantity;
            stockLogsToCreate.push({
              productId: prod.id,
              orderId: createdOrder.id,
              type: "ORDER_CANCELLED",
              quantityChange: item.quantity,
              stockAfter: prod.runningStock,
              note: `Pembatalan pesanan ${ord.orderNo}`,
              createdAt: cancelledAt,
            });
          }
        }
      }

      // 4. Simpan seluruh StockLog dan perbarui stok akhir tiap produk agar cocok persis dengan histori.
      if (stockLogsToCreate.length > 0) {
        await tx.stockLog.createMany({ data: stockLogsToCreate });
      }

      for (const prod of productBySku.values()) {
        await tx.product.update({
          where: { id: prod.id },
          data: { stock: prod.runningStock },
        });
      }
    },
    {
      maxWait: 10_000,
      timeout: 30_000,
    },
  );

  console.log("Seed NafisFood selesai dengan konsisten.");
}

main()
  .catch((err) => {
    console.error("Seed gagal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
