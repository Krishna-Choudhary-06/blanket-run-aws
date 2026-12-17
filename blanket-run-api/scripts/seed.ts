import { createBundle } from "../src/repositories/bundleRepository";
import { createPoint } from "../src/repositories/pointRepository";
import {
  createShelter,
  createShelterNeed,
} from "../src/repositories/shelterRepository";
import { BundleCategory } from "../src/types/entities";

process.env.TABLE_NAME ??= "BlanketRunTable";

async function ignoreIfExists(
  label: string,
  fn: () => Promise<unknown>
): Promise<void> {
  try {
    await fn();
    console.log(`[SEEDED] ${label}`);
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "ConditionalCheckFailedException"
    ) {
      console.log(`[SKIPPED] ${label} (already exists)`);
      return;
    }
    throw error;
  }
}

async function seed(): Promise<void> {
  console.log(`Seeding DynamoDB table: ${process.env.TABLE_NAME}`);

  // 1. Seed 2 Collection Points
  const points = [
    {
      pointId: "PT_SEED_001",
      name: "Central Campus Collection Center",
      city: "Patna",
      address: "12 MG Road, Boring Canal Crossing, Patna",
    },
    {
      pointId: "PT_SEED_002",
      name: "East Station Relief Hub",
      city: "Patna",
      address: "45 Station Road, Kankarbagh, Patna",
    },
  ];

  for (const pt of points) {
    await ignoreIfExists(`CollectionPoint ${pt.pointId}`, () =>
      createPoint(
        { name: pt.name, city: pt.city, address: pt.address },
        pt.pointId
      )
    );
  }

  // 2. Seed 3 Shelters with NEED#BLANKET and NEED#JACKET
  const shelters = [
    {
      shelterId: "SH_SEED_001",
      name: "Winter Care Shelter North",
      city: "Patna",
      address: "88 Bailey Road, Patna",
      needs: [
        { category: BundleCategory.BLANKET, requiredQty: 50 },
        { category: BundleCategory.JACKET, requiredQty: 30 },
      ],
    },
    {
      shelterId: "SH_SEED_002",
      name: "Riverbank Night Shelter",
      city: "Patna",
      address: "14 Gandhi Ghat Lane, Patna",
      needs: [
        { category: BundleCategory.BLANKET, requiredQty: 40 },
        { category: BundleCategory.JACKET, requiredQty: 20 },
      ],
    },
    {
      shelterId: "SH_SEED_003",
      name: "South Junction Warmth Home",
      city: "Patna",
      address: "203 Mithapur Bus Stand Road, Patna",
      needs: [
        { category: BundleCategory.BLANKET, requiredQty: 60 },
        { category: BundleCategory.JACKET, requiredQty: 25 },
      ],
    },
  ];

  for (const sh of shelters) {
    await ignoreIfExists(`Shelter ${sh.shelterId}`, () =>
      createShelter({
        shelterId: sh.shelterId,
        name: sh.name,
        city: sh.city,
        address: sh.address,
      })
    );

    for (const need of sh.needs) {
      await ignoreIfExists(
        `ShelterNeed ${sh.shelterId}#${need.category}`,
        () =>
          createShelterNeed({
            shelterId: sh.shelterId,
            category: need.category,
            requiredQty: need.requiredQty,
          })
      );
    }
  }

  // 3. Seed 5 Donation Bundles
  const bundles = [
    {
      bundleId: "BND_SEED_001",
      pointId: "PT_SEED_001",
      category: BundleCategory.BLANKET,
      quantity: 10,
    },
    {
      bundleId: "BND_SEED_002",
      pointId: "PT_SEED_001",
      category: BundleCategory.JACKET,
      quantity: 8,
    },
    {
      bundleId: "BND_SEED_003",
      pointId: "PT_SEED_001",
      category: BundleCategory.SWEATER,
      quantity: 12,
    },
    {
      bundleId: "BND_SEED_004",
      pointId: "PT_SEED_002",
      category: BundleCategory.BLANKET,
      quantity: 15,
    },
    {
      bundleId: "BND_SEED_005",
      pointId: "PT_SEED_002",
      category: BundleCategory.THERMAL,
      quantity: 20,
    },
  ];

  for (const bnd of bundles) {
    await ignoreIfExists(`Bundle ${bnd.bundleId}`, () =>
      createBundle(
        {
          pointId: bnd.pointId,
          category: bnd.category,
          quantity: bnd.quantity,
        },
        bnd.bundleId
      )
    );
  }

  console.log("Seed completed successfully.");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
