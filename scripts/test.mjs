import { mkdtempSync, readdirSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const tempRoot = realpathSync(tmpdir());
const scratch = mkdtempSync(path.join(tempRoot, 'ratecap-tests-'));
const tsx = path.join(root, 'node_modules/tsx/dist/cli.mjs');
const suites = ['packages/shared/src/__tests__', 'apps/server/src/__tests__', 'apps/worker/src/__tests__']
  .flatMap(directory => readdirSync(path.join(root, directory)).filter(name => name.endsWith('.test.ts')).map(name => path.join(directory, name)))
  .filter(suite => !process.argv[2] || process.argv.slice(2).some(selector => selector === path.basename(suite) || selector === suite.split(path.sep)[1]));
if (!suites.length) throw new Error('No test suites match the supplied selectors.');
let failed = false;
try {
  for (const [index, suite] of suites.entries()) {
    const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: 'sqlite', SQLITE_PATH: path.join(scratch, `suite-${index}.sqlite`),
      DEMO_MODE: 'true', SCHEDULER_ENABLED: 'false', RESEND_API_KEY: '', PASSWORD_RESET_FROM: '',
      PAYMENT_WEBHOOK_SECRET: 'whsec_test_secret_for_validation', VITE_APP_URL: 'http://localhost:3000',
      ALLOWED_ORIGINS: 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:3000' };
    console.log(`\nRunning ${suite} with an isolated SQLite fixture`);
    for (const args of [[path.join(root, 'packages/db/src/seed.ts')], ['--test', path.join(root, suite)]]) {
      const result = spawnSync(process.execPath, [tsx, ...args], { cwd: root, env, stdio: 'inherit', timeout: 120_000 });
      if (result.error || result.status !== 0) {
        if (result.error) console.error(result.error.message);
        failed = true;
        break;
      }
    }
  }
} finally {
  // Only the uniquely created test directory is removed, never a configured application database.
  const resolved = realpathSync(scratch);
  if (path.dirname(resolved) !== tempRoot || !path.basename(resolved).startsWith('ratecap-tests-')) throw new Error('Unsafe test cleanup target.');
  rmSync(resolved, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
