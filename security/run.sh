#!/usr/bin/env bash
# Runs the security test suite against the local Supabase started with `npx supabase start`.
set -euo pipefail
eval "$(npx supabase status -o env | sed -n -E 's/^(API_URL|ANON_KEY|SERVICE_ROLE_KEY|JWT_SECRET)=/export SUPABASE_\1=/p')"
export SUPABASE_URL="$SUPABASE_API_URL"
npx vitest run --config vitest.security.config.ts "$@"
