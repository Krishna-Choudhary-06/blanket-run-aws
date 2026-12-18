#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   USER_POOL_ID=ap-southeast-2_xxxxxxxxx AWS_REGION=ap-southeast-2 ./scripts/seed-users.sh
#
# Creates 3 demo Cognito users and assigns them to ADMIN, VOLUNTEER, and SHELTER_MANAGER groups.

: "${USER_POOL_ID:?USER_POOL_ID environment variable is required}"
AWS_REGION="${AWS_REGION:-ap-southeast-2}"
DEMO_PASSWORD="${DEMO_PASSWORD:-WinterRun123!}"

create_and_assign() {
  local email="$1"
  local group="$2"

  echo "Creating user: $email (group: $group)"
  aws cognito-idp admin-create-user \
    --region "$AWS_REGION" \
    --user-pool-id "$USER_POOL_ID" \
    --username "$email" \
    --user-attributes Name=email,Value="$email" Name=email_verified,Value=true \
    --message-action SUPPRESS \
    >/dev/null 2>&1 || echo "  User $email already exists, skipping create"

  aws cognito-idp admin-set-user-password \
    --region "$AWS_REGION" \
    --user-pool-id "$USER_POOL_ID" \
    --username "$email" \
    --password "$DEMO_PASSWORD" \
    --permanent

  aws cognito-idp admin-add-user-to-group \
    --region "$AWS_REGION" \
    --user-pool-id "$USER_POOL_ID" \
    --username "$email" \
    --group-name "$group"
}

create_and_assign "admin@blanketrun.dev" "ADMIN"
create_and_assign "volunteer@blanketrun.dev" "VOLUNTEER"
create_and_assign "shelter@blanketrun.dev" "SHELTER_MANAGER"

echo "Done! Demo users seeded with password: $DEMO_PASSWORD"
