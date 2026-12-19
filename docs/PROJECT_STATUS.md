# Blanket Run — Project Status

**Last Updated:** 2026-12-19  
**Current Milestone:** M4 — Auth & Frontend (Cognito & RBAC + Next.js Dashboards implemented locally, DynamoDB seeded & live integration tests verified, pending M4 AWS deploy & frontend dev run)

## Completed Features

- **M0: Repository & Environment**
  - Initialized repository and SAM project in `blanket-run-api/`.
  - Deployed `GET /health` endpoint to AWS (`blanket-run-api` stack in `ap-southeast-2`).
- **M1: Data & Inventory**
  - Defined `BlanketRunTable` (DynamoDB Single-Table Design, `PAY_PER_REQUEST`, `GSI1`, `GSI2`, `GSI3`, TTL `expiresAt`, Streams `NEW_AND_OLD_IMAGES`) in `blanket-run-api/template.yaml`.
  - Implemented `POST /points`, `GET /points`, `POST /bundles`, `GET /bundles`, `GET /bundles/{bundleId}`, `GET /shelters`, and `scripts/seed.ts`.
- **M2: Core Claiming**
  - Implemented atomic 4-item `TransactWriteCommand` + SHA-256 idempotency + `CancellationReasons` conflict mapping in `blanket-run-api/src/repositories/claimRepository.ts`.
  - Implemented `POST /bundles/{bundleId}/claim` handler in `blanket-run-api/src/handlers/claims/claimBundle.ts`.
- **M3: Claim Lifecycle & Automation**
  - Implemented `GET /volunteers/me/claims`, `POST /claims/{claimId}/pickup`, `POST /claims/{claimId}/deliver`, `PUT /shelters/{shelterId}/needs`, and `ExpireClaimsFunction` (EventBridge `ScheduleV2` `rate(1 minute)`).
- **M4: Cognito Auth, RBAC & Next.js Dashboards**
  - Migrated `BlanketRunApi` in `blanket-run-api/template.yaml` to `AWS::Serverless::HttpApi` with Cognito User Pool (`BlanketRunUserPool`), App Client (`BlanketRunUserPoolClient`), 3 User Pool Groups (`ADMIN`, `VOLUNTEER`, `SHELTER_MANAGER`), JWT Authorizer on all routes except `GET /health`, CORS, and `UserPoolId`/`UserPoolClientId`/`ApiUrl` outputs.
  - Added JWT + RBAC helper (`blanket-run-api/src/utils/auth.ts`) and `401`/`403` helpers (`blanket-run-api/src/utils/response.ts`), and enforced role checks on all 11 protected Lambda handlers (deriving `volunteerId` exclusively from `auth.userId`).
  - Added RBAC unit tests (`tests/unit/auth.test.ts`) and updated all M1–M3 unit/integration tests to pass JWT claims.
  - Built Next.js (`apps/web`) Cognito AuthContext (`src/context/AuthContext.tsx` including `confirmSignup` & `resendSignupCode`), typed API client (`src/lib/api.ts`), `ProtectedRoute` (`src/components/ProtectedRoute.tsx`), public Stitch-styled landing page (`/`), `/login` (with 6-digit email verification), `/admin` (with Collection Points table), `/volunteer`, and `/shelter` (with Incoming Deliveries table & Add Category Need form).
  - Added Cognito `PostConfirmation` Lambda trigger (`blanket-run-api/src/handlers/auth/postConfirmation.ts`) to auto-assign newly confirmed users to `VOLUNTEER`, plus `GET /shelters/{shelterId}/claims` (`blanket-run-api/src/handlers/shelters/listClaims.ts`) and upsert support in `PUT /shelters/{shelterId}/needs`.
  - Added structured JSON CloudWatch logging (`blanket-run-api/src/utils/logger.ts`) across handlers, `ExpireClaimsErrorAlarm` (`AWS::CloudWatch::Alarm`), and DynamoDB Streams `NotificationFunction` (`blanket-run-api/src/handlers/notifications/streamProcessor.ts`).
  - Removed unused `apps/web/src/components/AppHeader.tsx`.
  - Added interactive tactical city dispatch map simulation (`apps/web/src/components/DispatchMap.tsx`) on `/admin` with click-to-place Collection Point creation and animated hub-to-shelter flow arcs.
  - Added monorepo AWS Amplify Hosting build spec (`amplify.yml` targeting `appRoot: apps/web`).
  - Added project `README.md` with architecture diagram, live URLs, demo credentials, hackathon demo script, and concurrency test proof.
  - Added demo user seeding script (`blanket-run-api/scripts/seed-users.sh`).

## Tests Executed

- `npm --prefix blanket-run-api run compile` (`tsc --noEmit`): **Passed** (0 errors).
- `npm --prefix blanket-run-api test` (`vitest run tests/unit`): **Passed** (6 test files, 47 tests passed).
- `npm --prefix apps/web run build` (`next build`): **Passed** (all routes compiled & prerendered).
- `npm --prefix blanket-run-api run seed` (`TABLE_NAME=BlanketRunTable`, `AWS_REGION=ap-southeast-2`): **Passed** (2 Collection Points, 3 Shelters with 6 Shelter Needs, and 5 Bundles verified idempotently in live `BlanketRunTable`).
- `npm --prefix blanket-run-api run test:integration` (`RUN_INTEGRATION_TESTS=true`, `TABLE_NAME=BlanketRunTable`, `AWS_REGION=ap-southeast-2`): **Passed** (3 test files, 6 tests passed — M1 DynamoDB/GSI1, M2 20-request concurrency race & idempotency, M3 claim lifecycle & overdue expiration).

## Deployment Status

- `sam deploy` (`blanket-run-api` in `ap-southeast-2`): **Deployed** (`https://1qijbo5j0k.execute-api.ap-southeast-2.amazonaws.com/Prod`, CORS `FrontendUrl=https://blanket-run-aws-h26eg0.amplify.app`).
- `aws amplifygen3 deploy` (`blanket-run-aws` `production` in `ap-southeast-2`): **Deployed** (`https://blanket-run-aws-h26eg0.amplify.app`, HTTP 200).

## Exact Next Task

1. Run `sam build && sam deploy` in `blanket-run-api/`.
2. Run `blanket-run-api/scripts/seed-users.sh` with the deployed `UserPoolId` to create demo users.
3. Configure `apps/web/.env.local` from `.env.local.example` and start `npm run dev` in `apps/web/`.
