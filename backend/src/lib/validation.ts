import { z } from "zod";
import { AppError } from "./errors";

// Mengubah string kosong pada query URL (mis. ?categoryId=) menjadi undefined agar filter opsional tetap bersih.
export function emptyToUndefined(value: unknown): unknown {
  return value === "" ? undefined : value;
}

// Eksplisit memakai enum "true"|"false" karena z.coerce.boolean() mengubah string "false" menjadi true.
export const queryBooleanSchema = z.preprocess(
  emptyToUndefined,
  z
    .enum(["true", "false"], {
      error: "Nilai harus berupa 'true' atau 'false'",
    })
    .transform((val) => val === "true")
    .optional(),
);

const idParamSchema = z.coerce
  .number({ error: "ID harus berupa angka" })
  .int("ID harus berupa bilangan bulat")
  .positive("ID harus lebih besar dari 0");

export function parseIdParam(raw: unknown): number {
  const parsed = idParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Parameter ID tidak valid", [
      { field: "id", message: parsed.error.issues[0]?.message ?? "ID tidak valid" },
    ]);
  }
  return parsed.data;
}
