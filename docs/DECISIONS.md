# Blanket Run — Architecture & Engineering Decisions

## ADR-001: Consolidate SAM Infrastructure and Backend Code in `blanket-run-api/`

- **Date:** 2026-12-17
- **Context:** The initial repo scaffold had empty `services/api/` and `infrastructure/` directories, while `blanket-run-api/` held the active, deployed SAM template (`template.yaml`), `samconfig.toml`, `package.json`, and `src/handlers/health/index.ts`.
- **Decision:** Keep `blanket-run-api/` as the single authoritative SAM project and backend codebase to avoid duplicating `template.yaml` or splitting the deployed CloudFormation stack (`blanket-run-api`).
- **Consequences:** All M1+ handlers, repositories, validators, tests, and `BlanketRunTable` definitions live in `blanket-run-api/`.

## ADR-002: M1 DynamoDB Single-Table Key Patterns

- **Date:** 2026-12-17
- **Decision:** Use exact key patterns for M1:
  - Collection Point: `PK = POINT#<pointId>`, `SK = META`
  - Donation Bundle: `PK = BUNDLE#<bundleId>`, `SK = META`, `GSI1PK = POINT#<pointId>#STATUS#AVAILABLE`, `GSI1SK = CATEGORY#<category>#<bundleId>`
  - Shelter: `PK = SHELTER#<shelterId>`, `SK = META`
  - Shelter Need: `PK = SHELTER#<shelterId>`, `SK = NEED#<category>`
- **Consequences:** Bundle discovery (`GET /bundles`) uses `Query` on `GSI1` with zero `Scan` calls. Removing `GSI1PK`/`GSI1SK` when a bundle is claimed in M2 will automatically remove it from `GSI1`.

## ADR-003: Optimistic Version + Capacity Condition for ShelterNeed Reservation

- **Date:** 2026-12-18
- **Context:** DynamoDB `ConditionExpression` does not support arithmetic operators (`+`, `-`), so `requiredQty >= reservedQty + deliveredQty + :qty` cannot be evaluated inline in a condition expression.
- **Decision:** Pre-fetch `ShelterNeed` before the transaction, compute `newTotal = reservedQty + deliveredQty + bundleQuantity`, and enforce `attribute_exists(PK) AND #version = :expectedVersion AND requiredQty >= :newTotal` inside `TransactWriteCommand`.
- **Consequences:** Guarantees `reservedQty + deliveredQty <= requiredQty` atomically without invalid DynamoDB condition syntax, while failing fast with `404` if the shelter need does not exist.

## ADR-004: M3 Shelter Need Updates & Per-Shelter GSI3 Expiry Query

- **Date:** 2026-12-18
- **Context:**
  1. `PUT /shelters/{shelterId}/needs` requires enforcing `requiredQty >= reservedQty + deliveredQty`, which uses arithmetic (`+`) not supported in DynamoDB `ConditionExpression`.
  2. `ClaimItem` uses `GSI3PK = SHELTER#<shelterId>` and `GSI3SK = STATUS#<status>#<expiresAt>#<claimId>`.
- **Decision:**
  1. Pre-fetch `ShelterNeed` in `updateShelterNeed`, verify `requiredQty >= reservedQty + deliveredQty`, and update with optimistic version locking (`#version = :expectedVersion`).
  2. In `expireOverdueClaims`, list shelter IDs and query `GSI3` per shelter with `GSI3SK BETWEEN "STATUS#CLAIMED#" AND "STATUS#CLAIMED#<nowEpoch>#~"`, executing a conditional 3-item `TransactWriteCommand` per overdue claim and catching `TransactionCanceledException` gracefully.
- **Consequences:** Preserves existing M2 `GSI3` key patterns without breaking changes while keeping expiry idempotent and safe under concurrent/duplicate EventBridge Scheduler invocations.


