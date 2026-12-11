import { Router } from "express";
import { parseIdParam } from "../../lib/validation";
import {
  adjustStockSchema,
  createProductSchema,
  productListSchema,
  updateProductSchema,
} from "./products.schema";
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  getProductById,
  listProducts,
  updateProduct,
} from "./products.service";

export const productsRouter = Router();

// Express 5: req.query bersifat read-only, jadi diparse di dalam handler tanpa menimpa req.query.
productsRouter.get("/", async (req, res) => {
  const query = productListSchema.parse(req.query);
  const result = await listProducts(query);
  res.json(result);
});

productsRouter.get("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await getProductById(id);
  res.json({ data });
});

productsRouter.post("/", async (req, res) => {
  const input = createProductSchema.parse(req.body);
  const data = await createProduct(input);
  res.status(201).json({ data });
});

productsRouter.put("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const input = updateProductSchema.parse(req.body);
  const data = await updateProduct(id, input);
  res.json({ data });
});

productsRouter.delete("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  await deleteProduct(id);
  res.status(204).send();
});

productsRouter.post("/:id/adjust-stock", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const input = adjustStockSchema.parse(req.body);
  const data = await adjustProductStock(id, input);
  res.json({ data });
});
