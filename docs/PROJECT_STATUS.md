# Blanket Run — Project Status

**Last Updated:** 2026-12-18  
**Current Milestone:** M3 — Claim Lifecycle & Automation (Implemented locally, pending AWS deploy & live integration test)

## Completed Features

- **M0: Repository & Environment**
  - Initialized repository and SAM project in `blanket-run-api/`.
  - Deployed `GET /health` endpoint to AWS (`blanket-run-api` stack in `ap-southeast-2`).
- **M1: Data & Inventory**
  - Defined `BlanketRunTable` (DynamoDB Single-Table Design, `PAY_PER_REQUEST`, `GSI1`, `GSI2`, `GSI3`, TTL `expiresAt`, Streams `NEW_AND_OLD_IMAGES`) in `blanket-run-api/template.yaml`.
  - Implemented `POST /points`, `GET /points`, `POST /bundles`, `GET /bundles`, `GET /bundles/{bundleId}`, `GET /shelters`, and `scripts/seed.ts`.
- **M2: Core Claiming**
  - Added `Claim`, `ClaimStatus`, `IdempotencyRecord`, and `ClaimBundleResponse` types + `KeyBuilder` helpers in `blanket-run-api/src/types/entities.ts`.
  - Added `claimBundleSchema` (`shelterId`, `Idempotency-Key`, `x-volunteer-id`) and case-insensitive header helper in `blanket-run-api/src/validators/schemas.ts`.
  - Implemented atomic 4-item `TransactWriteCommand` + SHA-256 idempotency + `CancellationReasons` conflict mapping in `blanket-run-api/src/repositories/claimRepository.ts`.
  - Implemented `POST /bundles/{bundleId}/claim` handler in `blanket-run-api/src/handlers/claims/claimBundle.ts`.
  - Added `ClaimBundleFunction` with least-privilege IAM in `blanket-run-api/template.yaml`.
  - Added unit tests (`tests/unit/claimConcurrency.test.ts`) and 20-request concurrency integration test (`tests/integration/claimConcurrency.test.ts`).
- **M3: Claim Lifecycle & Automation**
  - Implemented `GET /volunteers/me/claims` (`listMyClaims.ts` → `listVolunteerClaims` querying `GSI2` with `ScanIndexForward: false`).
  - Implemented `POST /claims/{claimId}/pickup` (`pickupClaim.ts` → `pickupClaim` conditional `UpdateCommand` transitioning `CLAIMED → PICKED_UP` and updating `GSI3SK`).
  - Implemented `POST /claims/{claimId}/deliver` (`deliverClaim.ts` → `deliverClaim` 3-item `TransactWriteCommand` updating Claim, Bundle, and ShelterNeed `reservedQty → deliveredQty`).
  - Implemented `PUT /shelters/{shelterId}/needs` (`updateNeed.ts` → `updateShelterNeed` with optimistic version lock and `requiredQty >= reservedQty + deliveredQty` guard).
  - Implemented `ExpireClaimsFunction` (`expireClaims.ts` → `expireOverdueClaims`) triggered by EventBridge Scheduler (`ScheduleV2` `rate(1 minute)`) in `blanket-run-api/template.yaml`, releasing overdue claims, restoring bundle `GSI1PK`/`GSI1SK`, decrementing `reservedQty`, and skipping `TransactionCanceledException` gracefully.
  - Added unit tests (`tests/unit/claimLifecycle.test.ts`) and integration tests (`tests/integration/claimLifecycle.test.ts`).

## Tests Executed

- `npm --prefix blanket-run-api run compile` (`tsc --noEmit`): **Passed** (0 errors).
- `npm --prefix blanket-run-api test` (`vitest run tests/unit`): **Passed** (4 test files, 39 tests passed).
- `tests/integration/claimConcurrency.test.ts` & `tests/integration/claimLifecycle.test.ts`: Written; gated by `RUN_INTEGRATION_TESTS=true` (run against live `BlanketRunTable` after `sam deploy`).

## Deployment Status

- `sam deploy`: Pending user execution to deploy M2 + M3 functions (`ClaimBundleFunction`, `GetMyClaimsFunction`, `PickupClaimFunction`, `DeliverClaimFunction`, `UpdateShelterNeedFunction`, `ExpireClaimsFunction`).

## Known Issues

- `x-volunteer-id` / `x-role` headers are used as temporary identifiers until Cognito JWT authorization is wired in M4.

## Exact Next Task

1. Run `sam build && sam deploy` in `blanket-run-api/`.
2. Run `RUN_INTEGRATION_TESTS=true TABLE_NAME=BlanketRunTable AWS_REGION=ap-southeast-2 npm run test:integration` in `blanket-run-api/` against live AWS DynamoDB.
3. Begin **M4: Authentication & Authorization** (Amazon Cognito User Pool, API Gateway JWT authorizer, role-based access control).
