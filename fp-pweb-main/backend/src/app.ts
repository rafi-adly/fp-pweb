import cors from "cors";
import express from "express";
import { AppError } from "./lib/errors";
import { prisma } from "./lib/prisma";
import { errorHandler } from "./middleware/error-handler";

// app dipisahkan dari server.ts agar Supertest dapat mengimpor app tanpa membuka port server.
export const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  }),
);
app.use(express.json());

const apiRouter = express.Router();

apiRouter.get("/health", async (_req, res) => {
  await prisma.category.count();
  res.json({ data: { ok: true, db: "connected" } });
});

app.use("/api", apiRouter);

// Gotcha Express 5: wildcard route harus bernama (/*splat).
app.use("/api/*splat", (_req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", "Endpoint tidak ditemukan"));
});

app.use(errorHandler);
