# Blanket Run

**AWS Serverless Winter Donation & Volunteer Coordination Platform**  
*Built for WeMakeDevs × AWS Winter Hacks*

**Live App (AWS Amplify Gen 3):** https://blanket-run-aws-h26eg0.amplify.app  
**Live API (API Gateway HTTP API, `ap-southeast-2`):** `https://1qijbo5j0k.execute-api.ap-southeast-2.amazonaws.com/Prod`

---

## Overview

Blanket Run connects **Donation Collection Points → Volunteers → Shelters** with strict concurrency control so two volunteers can **never** claim the same donation bundle.

### Core Engineering Highlights

- **Atomic 4-Item DynamoDB Transactions (`TransactWriteCommand`):** Claiming a bundle atomically updates the bundle (`AVAILABLE → CLAIMED`, removing `GSI1` keys), creates the `CLAIM` item, reserves shelter demand (`reservedQty + qty <= requiredQty` with optimistic version locking), and records a SHA-256 `Idempotency-Key` snapshot.
- **Zero-Scan Access Patterns:** Single-table design (`BlanketRunTable`) with `GSI1` (available inventory by hub & category), `GSI2` (volunteer claim history), and `GSI3` (shelter claims & overdue expiry).
- **Automated Claim Expiration:** `EventBridge ScheduleV2` (`rate(1 minute)`) triggers `ExpireClaimsFunction` to release uncollected claims older than 20 minutes back to `GSI1` and decrement `reservedQty` idempotently.
- **Cognito JWT Auth & Server-Side RBAC:** Amazon Cognito User Pool (`ADMIN`, `VOLUNTEER`, `SHELTER_MANAGER` groups) + HTTP API JWT Authorizer + `PostConfirmation` Lambda trigger that auto-assigns self-registered users to `VOLUNTEER`.
- **Observability & Streams:** Structured JSON CloudWatch logs (`requestId`, `bundleId`, `claimId`, `shelterId`), `ExpireClaimsErrorAlarm` (`AWS::CloudWatch::Alarm`), and DynamoDB Streams `NotificationFunction`.

---

## Architecture

```text
Next.js 16 (apps/web, AWS Amplify Gen 3)
        │
        │  Cognito JWT (ID Token)
        ▼
API Gateway HTTP API (CognitoJwtAuthorizer)
        │
        ├── Points / Bundles / Shelters Lambdas ──┐
        ├── Atomic Claim / Pickup / Deliver ──────┼──▶ DynamoDB (BlanketRunTable)
        └── Cognito PostConfirmation Trigger      │       │
                                                  │       ├──▶ DynamoDB Streams ──▶ NotificationFunction
EventBridge Scheduler (rate(1 minute)) ───────────┘       └──▶ GSI1 / GSI2 / GSI3
        │
        ▼
ExpireClaimsFunction ──▶ CloudWatch Alarm (ExpireClaimsErrorAlarm)
```

---

## Repository Structure

```text
blanket-run/
├── apps/
│   └── web/                  # Next.js 16 + Tailwind CSS v4 frontend (/, /login, /admin, /volunteer, /shelter)
├── blanket-run-api/          # Authoritative AWS SAM project & TypeScript Lambda handlers
│   ├── src/
│   │   ├── handlers/         # auth, bundles, claims, health, notifications, points, shelters
│   │   ├── repositories/     # DynamoDB single-table transactions & GSI queries
│   │   ├── validators/       # Zod request schemas
│   │   └── utils/            # auth (JWT/RBAC), dynamodb, logger, response helpers
│   ├── scripts/
│   │   ├── seed.ts           # Idempotent DynamoDB inventory & shelter seeder
│   │   └── seed-users.sh     # Cognito demo user seeder
│   ├── tests/
│   │   ├── unit/             # Vitest unit tests (mocked DynamoDB)
│   │   └── integration/      # Live AWS DynamoDB tests (20-request race, lifecycle, expiry)
│   └── template.yaml         # SAM infrastructure template
└── docs/                     # PRD, Architecture, Data Model, ADRs, Status, Next Tasks
```

---

## Demo Credentials

Seeded via `blanket-run-api/scripts/seed-users.sh` (or use **Quick Fill Demo Account** on `/login`):

| Role | Email | Password | Dashboard |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@blanketrun.dev` | `WinterRun123!` | `/admin` |
| **Volunteer** | `volunteer@blanketrun.dev` | `WinterRun123!` | `/volunteer` |
| **Shelter Manager** | `shelter@blanketrun.dev` | `WinterRun123!` | `/shelter` |

*(New users can also self-register on `/login` with a 6-digit email verification code and are automatically added to `VOLUNTEER` by `PostConfirmationFunction`.)*

---

## Hackathon End-to-End Demo Script

1. **Admin (`/admin`)**
   - Sign in as `admin@blanketrun.dev`.
   - Click **+ Add Point** to create a new Collection Point and verify it appears in the **Collection Points** table.
   - Click **+ Register Bundle** to add a `BLANKET` bundle and verify it appears in **Available Inventory**.
2. **Volunteer (`/volunteer`)**
   - Sign in as `volunteer@blanketrun.dev`.
   - Filter available bundles by Collection Point / Category, select a destination Shelter, and click **Claim Bundle**.
   - Observe the **20-minute expiration countdown** in **My Active Claims** (and the **409 Conflict** guard if another volunteer or concurrent request tries to claim the same bundle).
   - Click **Confirm Pickup** (`CLAIMED → PICKED_UP`), then **Confirm Delivery** (`PICKED_UP → DELIVERED`).
3. **Shelter Manager (`/shelter`)**
   - Sign in as `shelter@blanketrun.dev`.
   - Select the target shelter to see the updated **`deliveredQty`** progress bar and the **Incoming Deliveries** table.
   - Try reducing `requiredQty` below `deliveredQty + reservedQty` and click **Save** to demonstrate the backend **409 Conflict** invariant guard (`requiredQty >= reservedQty + deliveredQty`).

---

## Local Setup & Deployment

### 1. Backend (`blanket-run-api/`)

```powershell
cd blanket-run-api
npm install
npm run compile
npm test

# Build & deploy with AWS SAM (set PYTHONUTF8=1 on Windows if path contains non-ASCII chars)
$env:PYTHONUTF8="1"
sam build
sam deploy --parameter-overrides FrontendUrl=https://blanket-run-aws-h26eg0.amplify.app

# Seed DynamoDB inventory & shelters
$env:TABLE_NAME="BlanketRunTable"
$env:AWS_REGION="ap-southeast-2"
npm run seed
```

### 2. Frontend (`apps/web/`)

```powershell
cd apps/web
cp .env.local.example .env.local
# Populate NEXT_PUBLIC_API_URL, NEXT_PUBLIC_COGNITO_USER_POOL_ID,
# NEXT_PUBLIC_COGNITO_CLIENT_ID, NEXT_PUBLIC_AWS_REGION
npm install
npm run dev
```

---

## Concurrency & Integration Test Proof

Run against live `BlanketRunTable` in `ap-southeast-2`:

```powershell
cd blanket-run-api
$env:RUN_INTEGRATION_TESTS="true"
$env:TABLE_NAME="BlanketRunTable"
$env:AWS_REGION="ap-southeast-2"
npm run test:integration
```

**Verified Results:**
- **Unit Tests (`vitest run tests/unit`):** 6 test files, **47 tests passed**.
- **Live AWS Integration Tests (`vitest run tests/integration`):** 3 test files, **6 tests passed**:
  - `dynamodb.test.ts` (3/3): Collection Point, Bundle + `GSI1` query, Shelter + ShelterNeed persistence.
  - `claimConcurrency.test.ts` (1/1): **20 concurrent claim requests** on a single `AVAILABLE` bundle → **exactly 1 succeeds (`201`)**, **19 fail (`409 Conflict`)**, idempotent replay returns `200`, and mismatched payload returns `409`.
  - `claimLifecycle.test.ts` (2/2): Full `claim → listMyClaims → pickup → deliver → updateNeed` lifecycle, plus overdue claim expiration restoring `GSI1` and decrementing `reservedQty` idempotently.
