import { describe, expect, it } from "vitest";
import { BundleCategory, KeyBuilder } from "../../src/types/entities";
import {
  bundleIdParamSchema,
  createBundleSchema,
  createPointSchema,
  listBundlesQuerySchema,
  parseJsonBody,
} from "../../src/validators/schemas";

describe("KeyBuilder", () => {
  it("formats collection point keys", () => {
    expect(KeyBuilder.pointPK("PT_001")).toBe("POINT#PT_001");
    expect(KeyBuilder.metaSK()).toBe("META");
  });

  it("formats bundle primary and GSI1 keys", () => {
    expect(KeyBuilder.bundlePK("BND_001")).toBe("BUNDLE#BND_001");
    expect(KeyBuilder.bundleAvailableGSI1PK("PT_001")).toBe(
      "POINT#PT_001#STATUS#AVAILABLE"
    );
    expect(KeyBuilder.bundleGSI1SK(BundleCategory.BLANKET, "BND_001")).toBe(
      "CATEGORY#BLANKET#BND_001"
    );
    expect(KeyBuilder.bundleCategoryPrefix(BundleCategory.JACKET)).toBe(
      "CATEGORY#JACKET#"
    );
  });

  it("formats shelter and need keys", () => {
    expect(KeyBuilder.shelterPK("SH_001")).toBe("SHELTER#SH_001");
    expect(KeyBuilder.shelterNeedSK(BundleCategory.THERMAL)).toBe(
      "NEED#THERMAL"
    );
  });
});

describe("Input Validators", () => {
  it("accepts valid collection point input", () => {
    const result = createPointSchema.safeParse({
      name: "Central Hub",
      city: "Patna",
      address: "12 MG Road, Patna",
    });
    expect(result.success).toBe(true);
  });

  it("rejects short or missing collection point fields", () => {
    const result = createPointSchema.safeParse({
      name: "A",
      city: "",
      address: "123",
    });
    expect(result.success).toBe(false);
  });

  it("accepts all valid BundleCategory enum values", () => {
    for (const category of Object.values(BundleCategory)) {
      const result = createBundleSchema.safeParse({
        pointId: "PT_001",
        category,
        quantity: 5,
      });
      expect(result.success).toBe(true);
    }
  });

  it("rejects invalid category, non-positive quantity, or non-integer quantity", () => {
    expect(
      createBundleSchema.safeParse({
        pointId: "PT_001",
        category: "INVALID_CAT",
        quantity: 5,
      }).success
    ).toBe(false);

    expect(
      createBundleSchema.safeParse({
        pointId: "PT_001",
        category: BundleCategory.BLANKET,
        quantity: 0,
      }).success
    ).toBe(false);

    expect(
      createBundleSchema.safeParse({
        pointId: "PT_001",
        category: BundleCategory.BLANKET,
        quantity: -3,
      }).success
    ).toBe(false);

    expect(
      createBundleSchema.safeParse({
        pointId: "PT_001",
        category: BundleCategory.BLANKET,
        quantity: 2.5,
      }).success
    ).toBe(false);
  });

  it("validates listBundlesQuerySchema with and without category", () => {
    expect(
      listBundlesQuerySchema.safeParse({ pointId: "PT_001" }).success
    ).toBe(true);
    expect(
      listBundlesQuerySchema.safeParse({
        pointId: "PT_001",
        category: BundleCategory.SOCKS,
      }).success
    ).toBe(true);
    expect(listBundlesQuerySchema.safeParse({}).success).toBe(false);
    expect(
      listBundlesQuerySchema.safeParse({
        pointId: "PT_001",
        category: "UNKNOWN",
      }).success
    ).toBe(false);
  });

  it("validates bundleIdParamSchema", () => {
    expect(bundleIdParamSchema.safeParse("BND_123").success).toBe(true);
    expect(bundleIdParamSchema.safeParse("   ").success).toBe(false);
  });

  it("handles malformed or missing JSON bodies in parseJsonBody", () => {
    expect(parseJsonBody(null, createPointSchema).success).toBe(false);
    expect(parseJsonBody("{bad-json", createPointSchema).success).toBe(false);
  });
});
