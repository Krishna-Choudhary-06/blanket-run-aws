# Blanket Run — Next Tasks

## Immediate (Deploy & Verify M2 + M3)

1. Build and deploy M2 + M3 from `blanket-run-api/`:
   - `sam build && sam deploy`
2. Run M2 concurrency and M3 lifecycle/expiration integration tests against live AWS DynamoDB:
   - `RUN_INTEGRATION_TESTS=true TABLE_NAME=BlanketRunTable AWS_REGION=ap-southeast-2 npm run test:integration`

## Milestone M4: Authentication & Authorization (Next)

1. Add Amazon Cognito User Pool and User Pool Client to `blanket-run-api/template.yaml`.
2. Wire Cognito authorizer to `BlanketRunApi` and replace temporary `x-volunteer-id` / `x-role` headers with verified JWT claims.
3. Enforce role-based access control (`ADMIN`, `VOLUNTEER`, `SHELTER_MANAGER`) in backend handlers.
