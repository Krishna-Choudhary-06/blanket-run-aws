# Blanket Run — Project Context Pack

**Project type:** AWS Serverless Donation & Volunteer Coordination Platform  
**Hackathon:** WeMakeDevs × AWS Winter Hacks  
**Primary backend:** Node.js + TypeScript  
**Infrastructure:** AWS SAM  
**Database:** Amazon DynamoDB  
**Frontend:** Next.js + TypeScript  
**Deployment:** Actual AWS cloud deployment

---

# 1. Project Vision

## Problem Statement

During winter, NGOs, volunteers, collection centers, and shelters coordinate donations of blankets, jackets, and other winter essentials.

This process often involves:
- Inventory being maintained manually.
- Multiple volunteers trying to claim the same donation.
- Shelters changing their requirements.
- Volunteers being unaware of available inventory.
- Incorrect allocation of donated items.
- Difficulty tracking collection, pickup, and delivery.

Blanket Run aims to solve these problems through a centralized, event-driven donation coordination platform.

## Product Vision

Build a reliable platform that connects:

**Donation Collection Points → Volunteers → Shelters**

The platform must maintain consistent inventory even when multiple volunteers interact with it simultaneously.

The most important technical feature is atomic donation claiming.

Two volunteers must never successfully claim the same bundle.

## Core Engineering Objective

Demonstrate real-world backend engineering through:

1. Distributed concurrency control.
2. DynamoDB conditional writes and transactions.
3. Idempotent APIs.
4. Event-driven processing.
5. State-machine-based workflows.
6. Authentication and role-based authorization.
7. Automated testing and cloud deployment.

---

# 2. Target Users and Roles

## Admin

Can:
- Create collection points.
- Register donated bundles.
- View inventory.
- View active claims.
- Monitor delivery status.

## Volunteer

Can:
- Authenticate.
- Browse available bundles.
- Select a shelter.
- Claim a bundle.
- View personal claims.
- Confirm pickup.
- Confirm delivery.

## Shelter Manager

Can:
- View shelter requirements.
- Update required quantities.
- Track reserved inventory.
- Track delivered inventory.

Authorization must be enforced by the backend, not just the frontend.

---

# 3. MVP Product Requirements

## Functional Requirements

### FR-01: Authentication

Users must authenticate before accessing protected functionality.

Use Amazon Cognito.

Initial roles:
- ADMIN
- VOLUNTEER
- SHELTER_MANAGER

### FR-02: Collection Points

Admins can create and manage collection points.

Each collection point includes:
- pointId
- name
- location
- city
- status

### FR-03: Donation Bundle Creation

Admins can register donated bundles.

Each bundle contains:
- bundleId
- category
- quantity
- collectionPointId
- status
- createdAt
- version

Initial categories:
- BLANKET
- JACKET
- CLOTHING
- OTHER

For the MVP, one bundle is claimed as a whole. Partial claims are not supported.

### FR-04: Inventory Discovery

Volunteers can browse available bundles by collection point and category.

Only bundles with AVAILABLE status should appear.

### FR-05: Atomic Claiming

A volunteer can claim an available bundle.

Requirements:
- Bundle must exist.
- Volunteer must be authenticated and active.
- Bundle must be AVAILABLE.
- Shelter must be active.
- Shelter must have sufficient remaining demand.
- Only one volunteer may successfully claim a bundle.
- Duplicate API requests must not create duplicate claims.

Use DynamoDB conditional writes and TransactWriteItems.

Never implement claiming as an ordinary read-then-update operation.

### FR-06: Shelter Requirement Management

Shelter managers can update required quantities.

A requirement cannot be reduced below the total of already reserved and delivered quantities without an explicit reallocation workflow.

For the MVP, reject such an update with a meaningful conflict response.

### FR-07: Pickup and Delivery

The volunteer can update a claim through:

CLAIMED → PICKED_UP → DELIVERED

Only valid transitions are permitted.

### FR-08: Claim Expiration

Uncollected claims expire after a configurable period.

Default MVP duration: 20 minutes.

An expired claim must release its bundle and its shelter demand reservation.

Use EventBridge Scheduler to invoke a periodic expiration processor.

### FR-09: Notifications

The MVP can use in-app status updates.

Optional later enhancement:
- DynamoDB Streams.
- Notification Lambda.
- SNS or another notification provider.

Notifications must be idempotent.

---

# 4. Non-Functional Requirements

- Inventory must not have multiple successful active claimants.
- Critical state changes must be atomic.
- API retries must be safe.
- Role-based authorization must be enforced server-side.
- Database access must follow actual access patterns.
- AWS permissions must follow least privilege.
- Errors must be understandable and structured.
- Every important operation must be logged.
- The system must be testable locally and against actual AWS.
- The application must not expose AWS credentials or private data.

---

# 5. Explicit MVP Scope

## Must Have

1. Admin creates collection points.
2. Admin registers donation bundles.
3. Volunteer authentication.
4. Browse available bundles.
5. Atomic bundle claiming.
6. Claim history.
7. Shelter requirements.
8. Pickup and delivery.
9. Concurrent-request testing.
10. AWS deployment.

## Should Have

1. Claim expiration.
2. Idempotency keys.
3. Shelter requirement updates.
4. CloudWatch logging.
5. Basic admin dashboard.

## Out of Scope for Initial MVP

- AI recommendations.
- Complex geographical route optimization.
- Real-time maps.
- Payments.
- Partial bundle claiming.
- Multi-region deployment.
- Advanced analytics.
- Automated NGO integrations.
- Native mobile applications.

Do not introduce out-of-scope functionality during the hackathon without explicit approval.

---

# 6. Technology Stack

## Frontend

- Next.js
- React
- TypeScript
- Tailwind CSS

## Backend

- Node.js
- TypeScript
- AWS Lambda
- AWS SDK for JavaScript v3

## AWS

- AWS SAM
- API Gateway
- DynamoDB
- Cognito
- EventBridge Scheduler
- CloudWatch
- Amplify Hosting
- S3 only when needed for optional proof images

## Testing

- Vitest or Jest
- AWS SDK v3 mocks
- Integration tests against DynamoDB
- API tests
- Concurrent-request tests

Do not introduce Express or another backend framework unless there is a clear reason. Lambda handlers and reusable service modules are sufficient for this MVP.

---

# 7. High-Level Architecture

```text
                  NEXT.JS FRONTEND
                         |
                         |
                 COGNITO AUTH
                         |
                         |
                  API GATEWAY
                         |
                 TYPESCRIPT LAMBDAS
                         |
            -------------------------
            |           |           |
        INVENTORY     CLAIMS      SHELTERS
            |           |           |
            -------------------------
                         |
                     DYNAMODB
                         |
             ------------------------
             |                      |
        DYNAMODB STREAMS       EVENTBRIDGE
             |                      |
       NOTIFICATION LAMBDA    EXPIRY LAMBDA
```

### Architecture principles

1. Frontend never accesses DynamoDB directly.
2. Backend validates every request.
3. Cognito identifies users.
4. Lambda enforces authorization and business rules.
5. DynamoDB stores the authoritative application state.
6. Critical state transitions are atomic.
7. Event consumers must handle duplicate processing.
8. Infrastructure is managed using AWS SAM.

For the initial implementation, API Gateway HTTP API with Cognito JWT authorization is preferred. Do not mix HTTP API and REST API configurations unnecessarily.

---

# 8. DynamoDB Data Model

Table name:

`BlanketRunTable`

Primary key:
- Partition key: PK (String)
- Sort key: SK (String)

## Entity 1: Collection Point

```json
{
  "PK": "POINT#P001",
  "SK": "META",
  "name": "College Collection Center",
  "city": "Patna",
  "status": "ACTIVE"
}
```

## Entity 2: Donation Bundle

```json
{
  "PK": "BUNDLE#B001",
  "SK": "META",
  "category": "BLANKET",
  "quantity": 5,
  "pointId": "P001",
  "status": "AVAILABLE",
  "version": 1,
  "GSI1PK": "POINT#P001",
  "GSI1SK": "STATUS#AVAILABLE#CATEGORY#BLANKET#B001"
}
```

A bundle represents one indivisible donation package for the MVP.

## Entity 3: Volunteer

```json
{
  "PK": "VOLUNTEER#V001",
  "SK": "META",
  "name": "Volunteer One",
  "status": "ACTIVE"
}
```

## Entity 4: Shelter

```json
{
  "PK": "SHELTER#S001",
  "SK": "META",
  "name": "Winter Care Shelter",
  "status": "ACTIVE"
}
```

## Entity 5: Shelter Requirement

```json
{
  "PK": "SHELTER#S001",
  "SK": "NEED#BLANKET",
  "requiredQty": 30,
  "reservedQty": 5,
  "deliveredQty": 10,
  "version": 1
}
```

Invariant:

`reservedQty + deliveredQty <= requiredQty`

## Entity 6: Claim

```json
{
  "PK": "CLAIM#C001",
  "SK": "META",
  "bundleId": "B001",
  "volunteerId": "V001",
  "shelterId": "S001",
  "category": "BLANKET",
  "quantity": 5,
  "status": "CLAIMED",
  "claimExpiresAt": "2026-12-17T12:00:00Z",
  "GSI2PK": "VOLUNTEER#V001",
  "GSI2SK": "CREATED#2026-12-17T11:40:00Z#CLAIM#C001",
  "GSI3PK": "CLAIM_STATUS#CLAIMED",
  "GSI3SK": "EXPIRES#2026-12-17T12:00:00Z#CLAIM#C001"
}
```

## Entity 7: Idempotency Record

```json
{
  "PK": "IDEMPOTENCY#V001#REQUEST123",
  "SK": "CLAIM",
  "claimId": "C001",
  "responseStatus": 200,
  "createdAt": "2026-12-17T11:40:00Z",
  "expiresAt": 1797500000
}
```

The idempotency record allows a retried request to return the original result.

Use a TTL attribute for eventual cleanup. Do not rely on TTL for immediate business-state transitions.

## Global Secondary Indexes

### GSI1: Available Inventory

- Partition key: GSI1PK
- Sort key: GSI1SK

Query available inventory at a collection point.

Remove its index attributes when a bundle is claimed. Restore them when a valid expiration or cancellation releases the bundle.

### GSI2: Volunteer Claims

- Partition key: GSI2PK
- Sort key: GSI2SK

Retrieve a volunteer's claim history.

### GSI3: Claims Requiring Expiration

- Partition key: GSI3PK
- Sort key: GSI3SK

Retrieve active claims with an expiration time earlier than the current time.

This global partition is acceptable for the small hackathon MVP. Reconsider partition distribution before using this design at substantial production scale.

Remember: GSI reads are eventually consistent. The GSI is for discovery; authoritative claim decisions must use conditional writes against the base table.

---

# 9. Critical Algorithm: Atomic Claim

The claim operation is the highest-priority engineering task.

## Correct workflow

1. Authenticate volunteer.
2. Validate volunteer role.
3. Read the idempotency record.
4. If a completed request already exists, return its stored result.
5. Validate bundle, volunteer, and shelter.
6. Generate claim ID.
7. Execute one DynamoDB transaction.

The transaction should:

### Operation A: Update Bundle

Condition:

`status = AVAILABLE`

Update:
- status = CLAIMED
- claimId = generated claim ID
- claimedBy = volunteer ID
- shelterId = shelter ID
- claimExpiresAt = expiration timestamp
- increment version

Remove GSI1 attributes.

### Operation B: Create Claim

Condition:

`attribute_not_exists(PK)`

Create the new claim and the required volunteer and expiration index attributes.

### Operation C: Reserve Shelter Demand

Condition:

`requiredQty >= reservedQty + deliveredQty + bundleQuantity`

Update:

`reservedQty = reservedQty + bundleQuantity`

### Operation D: Create Idempotency Record

Condition:

`attribute_not_exists(PK)`

Store the original claim response.

All four operations must be atomic.

If the transaction fails:
- Return the original result if the same idempotency request already succeeded.
- Return HTTP 409 if another volunteer claimed the bundle.
- Return an appropriate validation or demand-capacity error otherwise.

Use a unique idempotency key per user request.

Do not implement claim logic using a simple read followed by a normal update.

---

# 10. Claim State Machine

```text
AVAILABLE
    |
    v
CLAIMED
    |
    +----------> PICKED_UP
    |                 |
    |                 v
    |              DELIVERED
    |
    +----------> EXPIRED
    |                 |
    |                 v
    |             AVAILABLE
    |
    +----------> CANCELLED
                      |
                      v
                  AVAILABLE
```

Only valid transitions should be supported.

All transitions must use conditional writes or transactions.

## Expiration logic

A periodic EventBridge Scheduler invokes an expiration Lambda.

The Lambda:
1. Queries GSI3 for overdue claims.
2. Verifies the claim is still CLAIMED and overdue.
3. Executes a transaction.
4. Changes the claim to EXPIRED.
5. Releases the bundle to AVAILABLE.
6. Decreases the shelter's reserved quantity.
7. Restores GSI1 availability attributes.

The transaction must be conditional so duplicate expiration events are harmless.

DynamoDB TTL is not a replacement for this workflow.

---

# 11. API Contract

Use a consistent JSON response format.

## POST /bundles

Create donation bundle.

## GET /bundles

List available inventory.

Optional query parameters:
- pointId
- category

## GET /bundles/{bundleId}

Get bundle information.

## POST /bundles/{bundleId}/claim

Claim a bundle.

Header:

`Idempotency-Key: unique-request-key`

Body:

```json
{
  "shelterId": "S001"
}
```

## GET /volunteers/me/claims

Retrieve the authenticated volunteer's claims.

## POST /claims/{claimId}/pickup

Confirm pickup.

## POST /claims/{claimId}/deliver

Confirm delivery.

## GET /shelters

List shelters.

## PUT /shelters/{shelterId}/needs

Update shelter requirements.

Use:
- 200 for successful requests.
- 201 for resource creation.
- 400 for invalid input.
- 401 for unauthenticated requests.
- 403 for unauthorized operations.
- 404 for nonexistent resources.
- 409 for state conflicts.
- 500 for unexpected failures.

Never trust a user ID provided in the request body for identifying the authenticated user. Derive identity from the verified authentication token.

---

# 12. Testing Requirements

## Unit Tests

Test:
- Input validation.
- Bundle creation.
- Allowed state transitions.
- Shelter demand calculation.
- Idempotency logic.
- Expiration conditions.

## Integration Tests

Test:
- Lambda and DynamoDB interaction.
- Transaction success.
- Conditional transaction failure.
- Claim history retrieval.
- Shelter quantity updates.

## Concurrency Tests

Critical test:

Send 20 concurrent claims against the same available bundle.

Expected:
- Exactly one claim succeeds.
- All other conflicting requests fail.
- Exactly one active claim exists.
- Bundle status is CLAIMED.
- Shelter reservation is increased only once.

Also test:
- Same volunteer retries with the same idempotency key.
- Same volunteer submits a different request.
- Two volunteers race with different idempotency keys.
- An expired claim is processed twice.
- Delivery is submitted twice.

Run the critical concurrency tests against actual AWS DynamoDB. Local emulators are useful but should not be the only source of confidence.

---

# 13. Security Requirements

- Use Cognito for authentication.
- Enforce role authorization in backend handlers.
- Use least-privilege Lambda execution roles.
- Validate all request payloads.
- Never commit AWS credentials.
- Keep environment secrets out of Git.
- Restrict S3 bucket access if proof images are added.
- Avoid returning other volunteers' private information.
- Log correlation IDs and operation outcomes.
- Avoid storing unnecessary sensitive personal data.

---

# 14. Repository Structure

```text
blanket-run/
│
├── AGENTS.md
├── README.md
│
├── apps/
│   └── web/
│
├── services/
│   └── api/
│       ├── src/
│       │   ├── handlers/
│       │   ├── services/
│       │   ├── repositories/
│       │   ├── validators/
│       │   ├── middleware/
│       │   ├── types/
│       │   └── utils/
│       │
│       └── tests/
│
├── infrastructure/
│   └── template.yaml
│
└── docs/
    ├── PRD.md
    ├── ARCHITECTURE.md
    ├── DATA_MODEL.md
    ├── API_CONTRACT.md
    ├── DECISIONS.md
    ├── TEST_PLAN.md
    ├── PROJECT_STATUS.md
    └── NEXT_TASKS.md
```

Avoid duplicating infrastructure definitions. Keep one authoritative SAM template.

---

# 15. Implementation Milestones

## M0: Repository and environment

- Initialize GitHub repository.
- Configure AWS CLI.
- Install SAM CLI.
- Create Next.js application.
- Create TypeScript Lambda application.
- Deploy health-check endpoint.

## M1: Database and inventory

- Create DynamoDB table.
- Implement collection points.
- Implement bundle creation.
- Implement available inventory query.
- Add unit tests.

## M2: Core claiming engine

- Implement DynamoDB transaction.
- Implement conditional bundle update.
- Implement shelter reservation.
- Implement idempotency.
- Test simultaneous claims.

## M3: Claim lifecycle

- Implement pickup.
- Implement delivery.
- Implement expiration.
- Implement shelter requirement update.

## M4: Authentication and frontend

- Add Cognito.
- Implement role authorization.
- Connect APIs.
- Build dashboards.
- Test complete user journey.

## M5: Deployment and demonstration

- Deploy using SAM.
- Host frontend.
- Verify AWS permissions.
- Test production endpoints.
- Create demo dataset.
- Record demo.
- Document architecture and testing evidence.

---

# 16. Engineering Decisions

These decisions are the initial source of truth.

| Decision | Chosen approach |
|---|---|
| Backend | Node.js + TypeScript |
| Frontend | Next.js + TypeScript |
| Infrastructure | AWS SAM |
| Database | DynamoDB single-table design |
| Authentication | Cognito |
| API | API Gateway HTTP API |
| Inventory consistency | Conditional writes and transactions |
| Retry safety | Application-level idempotency keys |
| Claim expiration | EventBridge Scheduler + Lambda |
| Hosting | Amplify |
