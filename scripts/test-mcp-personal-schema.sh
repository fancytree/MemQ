#!/bin/sh
# Disposable local database only. This script never connects to Supabase Cloud.
set -eu
cd "$(dirname "$0")/.."
fixture_container="memq-personal-fixture-$$"
cleanup() { docker rm -f "$fixture_container" >/dev/null 2>&1 || true; }
trap cleanup EXIT HUP INT TERM
docker run -d --rm --name "$fixture_container" -e POSTGRES_PASSWORD=localtest-only public.ecr.aws/supabase/postgres:17.6.1.127 >/dev/null
ready=0
for i in $(seq 1 60); do
  if docker exec "$fixture_container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tAc 'SET ROLE anon; RESET ROLE; SET ROLE authenticated; SELECT auth.uid();' >/dev/null 2>&1; then
    ready=$((ready + 1))
    if [ "$ready" -ge 3 ]; then break; fi
  else
    ready=0
  fi
  sleep 1
done
if [ "$ready" -lt 3 ]; then
  echo 'Disposable database did not start' >&2
  exit 1
fi
# The database image lacks a complete Auth service. This simulated claim helper
# is used only in the disposable container; hosted OAuth has separate tests.
docker exec -i "$fixture_container" psql -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres <<'SQL'
INSERT INTO auth.users(id) VALUES ('11111111-1111-1111-1111-111111111111');
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.jwt() TO authenticated;
SQL
for sql in \
  supabase/tests/mcp_staging_core.sql \
  supabase/tests/mcp_personal_schema_fixture.sql \
  supabase/audits/mcp_oauth_rls_candidate.sql \
  supabase/tests/mcp_personal_schema_test.sql
do
  docker exec -i "$fixture_container" psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres < "$sql"
done
