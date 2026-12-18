# Changelog

## [M2] - 2026-12-18
### Added
- `Claim`, `ClaimStatus`, `IdempotencyRecord`, and `ClaimBundleResponse` types + key builders in `blanket-run-api/src/types/entities.ts`.
- `claimBundleSchema` and case-insensitive header lookup in `blanket-run-api/src/validators/schemas.ts`.
- Atomic `TransactWriteCommand` claiming + SHA-256 idempotency + `CancellationReasons` conflict handling in `blanket-run-api/src/repositories/claimRepository.ts`.
- `POST /bundles/{bundleId}/claim` Lambda handler in `blanket-run-api/src/handlers/claims/claimBundle.ts`.
- `ClaimBundleFunction` with least-privilege IAM in `blanket-run-api/template.yaml`.
- Unit tests (`tests/unit/claimConcurrency.test.ts`) and 20-request concurrency integration test (`tests/integration/claimConcurrency.test.ts`).

## [M1] - 2026-12-17
### Added
- `BlanketRunTable` DynamoDB single-table definition with `GSI1`, `GSI2`, `GSI3`, TTL (`expiresAt`), and Streams (`NEW_AND_OLD_IMAGES`) in `blanket-run-api/template.yaml`.
- Least-privilege IAM policies (`DynamoDBReadPolicy` / `DynamoDBCrudPolicy`) and `TABLE_NAME` env var for all Lambdas.
- Shared types (`src/types/entities.ts`), DynamoDB client singleton (`src/utils/dynamodb.ts`), CORS JSON response helpers (`src/utils/response.ts`), and Zod validators (`src/validators/schemas.ts`).
- Repositories (`pointRepository.ts`, `bundleRepository.ts`, `shelterRepository.ts`).
- Lambda handlers for `POST /points`, `GET /points`, `POST /bundles`, `GET /bundles`, `GET /bundles/{bundleId}`, and `GET /shelters`.
- Idempotent seed script (`scripts/seed.ts`).
- Unit tests (`tests/unit/validators.test.ts`, `tests/unit/handlers.test.ts`) and DynamoDB integration tests (`tests/integration/dynamodb.test.ts`).

## [M0] - 2026-12-17
### Added
- Initialized `blanket-run-api` SAM project and deployed `GET /health` endpoint.
