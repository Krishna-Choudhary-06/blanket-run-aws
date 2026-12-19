# Blanket Run — Next Tasks

## Immediate (Deploy & Verify M4)

1. Build and deploy M4 from `blanket-run-api/` (on Windows with emoji in parent path, set `$env:PYTHONUTF8="1"`):
   - `sam build && sam deploy`
   - Once frontend is hosted, update CORS for production:
     `sam deploy --parameter-overrides FrontendUrl=https://<your-deployed-frontend-url>`
2. Seed the 3 demo Cognito users (`admin@blanketrun.dev`, `volunteer@blanketrun.dev`, `shelter@blanketrun.dev`):
   - `USER_POOL_ID=<UserPoolId> AWS_REGION=ap-southeast-2 ./scripts/seed-users.sh`
3. Configure `apps/web/.env.local` with `ApiUrl`, `UserPoolId`, `UserPoolClientId`, and `AWS_REGION`, then run:
   - `cd apps/web && npm run dev`
4. Push to GitHub (`Krishna-Choudhary-06/blanket-run-aws`) and connect `apps/web` to AWS Amplify Hosting (using root `amplify.yml`) with the 4 `NEXT_PUBLIC_*` environment variables.
5. Verify end-to-end login and role-based flows for `/`, `/login`, `/admin`, `/volunteer`, and `/shelter` on both localhost and the live `https://*.amplifyapp.com` URL.
