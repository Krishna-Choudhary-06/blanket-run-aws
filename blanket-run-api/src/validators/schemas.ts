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

export const claimBundleBodySchema = z.object({
  shelterId: z.string().trim().min(1, "shelterId is required"),
});

export type ClaimBundleBodyInput = z.infer<typeof claimBundleBodySchema>;

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(1, "Idempotency-Key header is required")
  .max(128, "Idempotency-Key header must be at most 128 characters");

export const volunteerIdHeaderSchema = z
  .string()
  .trim()
  .min(1, "x-volunteer-id header is required")
  .max(128, "x-volunteer-id header must be at most 128 characters");

export const claimBundleSchema = z.object({
  bundleId: bundleIdParamSchema,
  shelterId: z.string().trim().min(1, "shelterId is required"),
  idempotencyKey: idempotencyKeySchema,
  volunteerId: volunteerIdHeaderSchema,
});

export type ClaimBundleInput = z.infer<typeof claimBundleSchema>;

export const claimIdParamSchema = z
  .string()
  .trim()
  .min(1, "claimId path parameter is required");

export const shelterIdParamSchema = z
  .string()
  .trim()
  .min(1, "shelterId path parameter is required");

export const updateShelterNeedBodySchema = z.object({
  category: z.nativeEnum(BundleCategory, {
    message: `category must be one of: ${Object.values(BundleCategory).join(", ")}`,
  }),
  requiredQty: z
    .number()
    .int("requiredQty must be an integer")
    .min(0, "requiredQty must be 0 or greater"),
});

export type UpdateShelterNeedBodyInput = z.infer<
  typeof updateShelterNeedBodySchema
>;

export function getHeaderIgnoreCase(
  headers: Record<string, string | undefined> | null | undefined,
  headerName: string
): string | undefined {
  if (!headers) {
    return undefined;
  }
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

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
