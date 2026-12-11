import { Router } from "express";
import { parseIdParam } from "../../lib/validation";
import { categoryBodySchema, categoryListSchema } from "./categories.schema";
import {
  createCategory,
  deleteCategory,
  getCategoryById,
  listCategories,
  updateCategory,
} from "./categories.service";

export const categoriesRouter = Router();

categoriesRouter.get("/", async (req, res) => {
  const query = categoryListSchema.parse(req.query);
  const data = await listCategories(query);
  res.json({ data });
});

categoriesRouter.get("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await getCategoryById(id);
  res.json({ data });
});

categoriesRouter.post("/", async (req, res) => {
  const input = categoryBodySchema.parse(req.body);
  const data = await createCategory(input);
  res.status(201).json({ data });
});

categoriesRouter.put("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const input = categoryBodySchema.parse(req.body);
  const data = await updateCategory(id, input);
  res.json({ data });
});

categoriesRouter.delete("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  await deleteCategory(id);
  res.status(204).send();
});
