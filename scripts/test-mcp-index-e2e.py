#!/usr/bin/env python3
"""Disposable local Auth + MCP integration. Never points at a hosted project."""
import base64
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

repo = Path(__file__).resolve().parents[1]
broker_source = repo / 'mcp-broker'
assert (broker_source / 'node_modules/.bin/wrangler').exists(), 'Install the broker dependencies first'
task_env = {**os.environ, 'NPM_CONFIG_CACHE': os.environ.get('NPM_CONFIG_CACHE', '/private/tmp/memq-npm-cache'), 'WRANGLER_SEND_METRICS': 'false'}
# MEMQ_SUPABASE_CLI=supabase uses an installed CLI when the offline npm cache is empty.
cli = os.environ.get('MEMQ_SUPABASE_CLI', '').split() or ['npx', '--offline', '--yes', 'supabase@latest']

# Refuse to start if any configured test port is already used. Never stop an
# existing project to make room. This check is advisory; startup must still fail
# safely if another process acquires a port afterward.
for port in [*range(58420, 58430), 19887, 20093]:
    with socket.socket() as sock:
        try:
            sock.bind(('127.0.0.1', port))
        except OSError as error:
            raise SystemExit(f'Test port {port} is already in use; no services were changed') from error

root = Path(tempfile.mkdtemp(prefix='memq-index-e2e-'))
project_id = root.name
worker = None
start_attempted = False
log = None
try:
    subprocess.run([*cli, 'init', '--workdir', str(root)], env=task_env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    config_file = root / 'supabase/config.toml'
    config = config_file.read_text()
    replacements = {
        f'project_id = "{project_id}"': f'project_id = "{project_id}"',
        '5432': '5842',
        'inspector_port = 8083': 'inspector_port = 20093',
        'site_url = "http://127.0.0.1:3000"': 'site_url = "http://127.0.0.1:19887"',
        '# external_url = ""': 'external_url = "http://127.0.0.1:58421/auth/v1"',
        'additional_redirect_urls = ["https://127.0.0.1:3000"]': 'additional_redirect_urls = ["http://127.0.0.1:19887/**"]',
        '[auth.oauth_server]\n# Enable OAuth server functionality\nenabled = false': '[auth.oauth_server]\n# Enable OAuth server functionality\nenabled = true',
        'allow_dynamic_registration = false': 'allow_dynamic_registration = true',
    }
    for old, new in replacements.items():
        if old not in config:
            raise RuntimeError('Unexpected CLI configuration; refusing to start test services')
        config = config.replace(old, new)
    config_file.write_text(config)
    migrations = root / 'supabase/migrations'
    migrations.mkdir(exist_ok=True)
    shutil.copy2(repo / 'supabase/tests/mcp_staging_core.sql', migrations / '20261113000100_mcp_test_core.sql')
    for name in ('20261113090000_add_lesson_cover_style.sql', '20261113100000_add_mcp_create_lesson.sql', '20261113120000_add_mcp_update_card.sql', '20261113130000_add_mcp_practice_questions.sql', '20261113140000_add_mcp_cards_with_practice.sql', '20261113150000_track_practice_revision.sql'):
        shutil.copy2(repo / 'supabase/migrations' / name, migrations / name)
    shutil.copy2(repo / 'supabase/tests/mcp_oauth_real_auth_fixture.sql', migrations / '20261113160000_oauth_test_fixture.sql')
    shutil.copy2(repo / 'supabase/migrations/20261115123759_add_review_events.sql', migrations / '20261115123759_add_review_events.sql')
    shutil.copy2(repo / 'supabase/audits/mcp_oauth_rls_candidate.sql', migrations / '20261115140000_oauth_candidate.sql')
    broker = root / 'broker'
    broker.mkdir()
    shutil.copytree(broker_source / 'src', broker / 'src')
    (broker / 'node_modules').symlink_to(broker_source / 'node_modules')
    for name in ('package.json', 'tsconfig.json', 'worker-configuration.d.ts'):
        shutil.copy2(broker_source / name, broker / name)
    (broker / 'wrangler.jsonc').write_text('{"name":"memq-index-e2e-local","main":"src/index.ts","compatibility_date":"2026-11-13","compatibility_flags":["nodejs_compat"],"workers_dev":false,"kv_namespaces":[{"binding":"OAUTH_KV","id":"local-only"}],"durable_objects":{"bindings":[{"name":"GRANT_COORDINATORS","class_name":"GrantCoordinator"},{"name":"CONNECTION_INDEX","class_name":"ConnectionIndex"}]},"migrations":[{"tag":"v1","new_sqlite_classes":["GrantCoordinator","ConnectionIndex"]}]}')
    # Keep the shared test's explicit project allowlist; this private copy gains
    # exactly the freshly created path and its expected project ID and port.
    test_script = (broker_source / 'scripts/test-local-broker.py').read_text()
    marker = "port_by_project={'/private/tmp/memq-oauth-local'"
    assert marker in test_script
    test_script = test_script.replace(marker, f"port_by_project={{{str(root)!r}:({project_id!r},58421),'/private/tmp/memq-oauth-local'", 1)
    (root / 'test-local.py').write_text(test_script)
    log = (root / 'test.log').open('w')
    start_attempted = True
    subprocess.run([*cli, 'start', '--workdir', str(root), '-x', 'realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor'], env=task_env, check=True, stdout=log, stderr=log)
    test_env = {**task_env, 'MEMQ_MCP_TEST_WORKDIR': str(root), 'MEMQ_BROKER_TEST_PORT': '19887', 'MEMQ_COORDINATED_TEST': '1', 'MEMQ_BOUND_REFRESH_TEST': '1', 'MEMQ_TEST_OAUTH_RLS': '1'}
    subprocess.run(['python3', str(root / 'test-local.py'), 'prepare'], cwd=broker, env=test_env, check=True, stdout=log, stderr=log)
    with (broker / '.dev.vars').open('a') as variables:
        variables.write('COORDINATED_LOCAL_TEST=true\nCOORDINATED_INDEX_LOCAL_TEST=true\nSESSION_ENCRYPTION_KEY=' + base64.urlsafe_b64encode(bytes(32)).decode().rstrip('=') + '\n')
    (broker / '.dev.vars').chmod(0o600)
    worker = subprocess.Popen([str(broker / 'node_modules/.bin/wrangler'), 'dev', '--local', '--ip', '127.0.0.1', '--port', '19887', '--persist-to', str(root / 'state')], cwd=broker, env={**test_env, 'XDG_CONFIG_HOME': str(root / 'xdg')}, stdout=log, stderr=log, start_new_session=True)
    for _ in range(100):
        if worker.poll() is not None:
            raise RuntimeError('Local broker exited before becoming ready')
        try:
            with urllib.request.urlopen('http://127.0.0.1:19887/.well-known/oauth-authorization-server', timeout=1) as response:
                if response.status == 200:
                    break
        except (OSError, urllib.error.URLError):
            time.sleep(0.2)
    else:
        raise RuntimeError('Local broker did not become ready')
    subprocess.run(['python3', str(root / 'test-local.py')], cwd=broker, env=test_env, check=True, stdout=log, stderr=log)
    log.flush()
    for line in (root / 'test.log').read_text().splitlines():
        if line.startswith('AUTH_METADATA_AUDIT: '): print(line)
    print('Passed: isolated Auth, coordinated index, consent, CRUD, refresh and revocation.')
finally:
    if worker and worker.poll() is None:
        try:
            os.killpg(worker.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            worker.wait(timeout=10)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(worker.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            worker.wait()
    if start_attempted:
        stopped = subprocess.run([*cli, 'stop', '--project-id', project_id, '--no-backup', '--workdir', str(root)], env=task_env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if stopped.returncode:
            raise RuntimeError(f'Could not stop isolated project {project_id}; inspect it before retrying')
    if log:
        log.close()
        # MEMQ_E2E_LOG=<path> keeps the run's log, which is otherwise deleted with
        # the disposable project. It holds only throwaway local values.
        if os.environ.get('MEMQ_E2E_LOG'):
            shutil.copy2(root / 'test.log', os.environ['MEMQ_E2E_LOG'])
    shutil.rmtree(root)
