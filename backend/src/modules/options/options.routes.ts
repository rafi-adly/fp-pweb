import { Router } from "express";
import { z } from "zod";
import { queryBooleanSchema } from "../../lib/validation";
import {
  getCategoryOptions,
  getOrderStatusOptions,
  getProductOptions,
} from "./options.service";

export const optionsRouter = Router();

const productOptionsQuerySchema = z.object({
  activeOnly: queryBooleanSchema,
});

optionsRouter.get("/categories", async (_req, res) => {
  const data = await getCategoryOptions();
  res.json({ data });
});

optionsRouter.get("/products", async (req, res) => {
  const query = productOptionsQuerySchema.parse(req.query);
  const data = await getProductOptions(query.activeOnly);
  res.json({ data });
});

optionsRouter.get("/order-statuses", (_req, res) => {
  res.json({ data: getOrderStatusOptions() });
});
