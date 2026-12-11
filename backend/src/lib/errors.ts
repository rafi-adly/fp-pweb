export type FieldError = {
  field: string;
  message: string;
};

// Memakai deklarasi field eksplisit (bukan parameter property) agar aman dengan tsconfig ketat.
export class AppError extends Error {
  status: number;
  code: string;
  details?: FieldError[];

  constructor(status: number, code: string, message: string, details?: FieldError[]) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
