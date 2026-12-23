#!/usr/bin/env bash
# Build Disc Drop and publish it to https://disc-drop.aws-playground.net
# (S3 bucket behind CloudFront). Usage: npm run deploy
#
# Needs an AWS CLI profile allowed to write the bucket; defaults to
# "claude-code" (sign in with: aws login --profile claude-code).
#
# Caching: files in assets/ have content hashes in their names, so they are
# cached for a year; index.html is never cached, so a new deploy is visible
# at once and no CloudFront invalidation is needed.
set -euo pipefail

BUCKET=disc-drop-aws-playground
REGION=eu-west-2
SITE=https://disc-drop.aws-playground.net
export AWS_PROFILE="${AWS_PROFILE:-claude-code}"

cd "$(dirname "$0")/.."

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Warning: uncommitted changes; deploying the working tree as it is." >&2
fi

echo "Checking AWS sign-in ($AWS_PROFILE)..."
aws sts get-caller-identity --query Arn --output text

npm run build

# Assets first, so the new index.html never points at files not yet uploaded.
aws s3 sync dist/assets "s3://$BUCKET/assets" --region "$REGION" \
  --cache-control 'public,max-age=31536000,immutable' --only-show-errors
aws s3 cp dist/index.html "s3://$BUCKET/index.html" --region "$REGION" \
  --cache-control 'no-cache' --content-type 'text/html; charset=utf-8' --only-show-errors

# Drop old hashed assets the new build no longer uses. Safe for players
# mid-game only after their next page load, which is fine for this game.
aws s3 sync dist/assets "s3://$BUCKET/assets" --region "$REGION" --delete \
  --cache-control 'public,max-age=31536000,immutable' --only-show-errors

code=$(curl -sS -o /dev/null -w '%{http_code}' "$SITE/")
echo "Deployed $(git rev-parse --short HEAD) to $SITE (HTTP $code)"
