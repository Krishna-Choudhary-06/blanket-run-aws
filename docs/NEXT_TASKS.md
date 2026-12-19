# Blanket Run — Next Tasks

## Completed
- Backend (`blanket-run-api`) deployed to `ap-southeast-2` (`https://1qijbo5j0k.execute-api.ap-southeast-2.amazonaws.com/Prod`) with CORS `FrontendUrl=https://blanket-run-aws-h26eg0.amplify.app`.
- Frontend (`apps/web`) deployed to AWS Amplify Gen 3 (`https://blanket-run-aws-h26eg0.amplify.app`).

## Immediate (End-to-End Verification & Demo Prep)

1. Seed the 3 demo Cognito users (`admin@blanketrun.dev`, `volunteer@blanketrun.dev`, `shelter@blanketrun.dev`) if not already seeded:
   - `USER_POOL_ID=ap-southeast-2_gIP3u6YUA AWS_REGION=ap-southeast-2 ./scripts/seed-users.sh`
2. Verify end-to-end login and role-based flows on `https://blanket-run-aws-h26eg0.amplify.app` for `/`, `/login`, `/admin`, `/volunteer`, and `/shelter`.
