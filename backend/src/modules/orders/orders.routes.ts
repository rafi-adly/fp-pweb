import { Router } from "express";
import { parseIdParam } from "../../lib/validation";
import { orderBodySchema, orderListSchema, rejectOrderSchema } from "./orders.schema";
import {
  cancelOrder,
  completeOrder,
  confirmOrder,
  createOrder,
  deleteOrder,
  getOrderById,
  listOrders,
  rejectOrder,
  shipOrder,
  updateOrder,
} from "./orders.service";

export const ordersRouter = Router();

// Express 5: req.query bersifat read-only, jadi diparse di dalam handler tanpa menimpa req.query.
ordersRouter.get("/", async (req, res) => {
  const query = orderListSchema.parse(req.query);
  const result = await listOrders(query);
  res.json(result);
});

ordersRouter.get("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await getOrderById(id);
  res.json({ data });
});

ordersRouter.post("/", async (req, res) => {
  const input = orderBodySchema.parse(req.body);
  const data = await createOrder(input);
  res.status(201).json({ data });
});

ordersRouter.put("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const input = orderBodySchema.parse(req.body);
  const data = await updateOrder(id, input);
  res.json({ data });
});

ordersRouter.delete("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  await deleteOrder(id);
  res.status(204).send();
});

ordersRouter.post("/:id/confirm", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await confirmOrder(id);
  res.json({ data });
});

ordersRouter.post("/:id/reject", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const { reason } = rejectOrderSchema.parse(req.body);
  const data = await rejectOrder(id, reason);
  res.json({ data });
});

ordersRouter.post("/:id/ship", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await shipOrder(id);
  res.json({ data });
});

ordersRouter.post("/:id/complete", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await completeOrder(id);
  res.json({ data });
});

ordersRouter.post("/:id/cancel", async (req, res) => {
  const id = parseIdParam(req.params.id);
  const data = await cancelOrder(id);
  res.json({ data });
});
