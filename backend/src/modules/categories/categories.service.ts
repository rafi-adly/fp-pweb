import { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import type { CategoryBodyInput, CategoryListQuery } from "./categories.schema";

export async function listCategories(query: CategoryListQuery) {
  return prisma.category.findMany({
    where: query.search
      ? { name: { contains: query.search, mode: "insensitive" } }
      : undefined,
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: { products: true },
      },
    },
  });
}

export async function getCategoryById(id: number) {
  const category = await prisma.category.findUnique({
    where: { id },
    include: {
      _count: {
        select: { products: true },
      },
    },
  });

  if (!category) {
    throw new AppError(404, "NOT_FOUND", "Kategori tidak ditemukan");
  }

  return category;
}

export async function createCategory(input: CategoryBodyInput) {
  return prisma.category.create({
    data: {
      name: input.name,
      description: input.description ?? null,
    },
    include: {
      _count: {
        select: { products: true },
      },
    },
  });
}

export async function updateCategory(id: number, input: CategoryBodyInput) {
  await getCategoryById(id);

  return prisma.category.update({
    where: { id },
    data: {
      name: input.name,
      ...(input.description !== undefined ? { description: input.description } : {}),
    },
    include: {
      _count: {
        select: { products: true },
      },
    },
  });
}

export async function deleteCategory(id: number) {
  await getCategoryById(id);

  // Kategori tidak boleh dihapus jika masih dipakai produk agar integritas katalog tetap terjaga.
  const productCount = await prisma.product.count({
    where: { categoryId: id },
  });

  if (productCount > 0) {
    throw new AppError(
      409,
      "CATEGORY_IN_USE",
      "Kategori tidak dapat dihapus karena masih memiliki produk",
    );
  }

  await prisma.category.delete({ where: { id } });
}
