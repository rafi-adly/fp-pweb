import { Router } from "express";
import { orderFilterSchema } from "../orders/orders.schema";
import { getDashboardSummary } from "./dashboard.service";

export const dashboardRouter = Router();

// Memakai orderFilterSchema yang sama dengan GET /orders agar parameter filter 100% seragam.
dashboardRouter.get("/summary", async (req, res) => {
  const filter = orderFilterSchema.parse(req.query);
  const data = await getDashboardSummary(filter);
  res.json({ data });
});
