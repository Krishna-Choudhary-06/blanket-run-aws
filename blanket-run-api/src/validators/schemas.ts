import { z } from "zod";
import { BundleCategory } from "../types/entities";

export const createPointSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "name must be at least 2 characters")
    .max(120, "name must be at most 120 characters"),
  city: z
    .string()
    .trim()
    .min(2, "city must be at least 2 characters")
    .max(80, "city must be at most 80 characters"),
  address: z
    .string()
    .trim()
    .min(4, "address must be at least 4 characters")
    .max(250, "address must be at most 250 characters"),
});

export type CreatePointInput = z.infer<typeof createPointSchema>;

export const createBundleSchema = z.object({
  pointId: z.string().trim().min(1, "pointId is required"),
  category: z.nativeEnum(BundleCategory, {
    message: `category must be one of: ${Object.values(BundleCategory).join(", ")}`,
  }),
  quantity: z
    .number()
    .int("quantity must be an integer")
    .positive("quantity must be greater than 0"),
});

export type CreateBundleInput = z.infer<typeof createBundleSchema>;

export const listBundlesQuerySchema = z.object({
  pointId: z.string().trim().min(1, "pointId query parameter is required"),
  category: z
    .nativeEnum(BundleCategory, {
      message: `category must be one of: ${Object.values(BundleCategory).join(", ")}`,
    })
    .optional(),
});

export type ListBundlesQuery = z.infer<typeof listBundlesQuerySchema>;

export const bundleIdParamSchema = z
  .string()
  .trim()
  .min(1, "bundleId path parameter is required");

export function parseJsonBody<T>(
  rawBody: string | null,
  schema: z.ZodType<T>
):
  | { success: true; data: T }
  | { success: false; message: string; details: unknown } {
  if (!rawBody) {
    return {
      success: false,
      message: "Request body is required",
      details: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return {
      success: false,
      message: "Request body must be valid JSON",
      details: null,
    };
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    return {
      success: false,
      message: "Validation failed",
      details: result.error.flatten().fieldErrors,
    };
  }

  return { success: true, data: result.data };
}
