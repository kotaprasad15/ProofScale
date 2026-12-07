import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep the demo identities and fixture data in their own local database.
const root = fileURLToPath(new URL('../', import.meta.url));
const dataDir = path.join(root, '.local');
mkdirSync(dataDir, { recursive: true });
const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: path.join(dataDir, 'ratecap-demo.sqlite'),
  SQLITE_PATH: path.join(dataDir, 'ratecap-demo.sqlite'),
  DEMO_MODE: 'true',
  VITE_DEMO_MODE: 'true',
  VITE_API_URL: '',
  SCHEDULER_ENABLED: 'false',
};
const children = new Set();
let stopping = false;
function launch(cli, args, cwd = root) {
  const child = spawn(process.execPath, [path.join(root, cli), ...args], { cwd, env, stdio: 'inherit', windowsHide: true });
  children.add(child);
  child.on('error', error => { console.error(error.message); stop(1); });
  child.on('exit', () => children.delete(child));
  return child;
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach(child => child.kill());
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

const seed = launch('node_modules/tsx/dist/cli.mjs', ['packages/db/src/seed.ts']);
seed.on('exit', code => {
  if (stopping || code !== 0) return stop(code || 1);
  console.log('\nRatecap demo: http://127.0.0.1:3000/signin');
  console.log('Owner: lead@acme.dev | Tester: qa.tester@acme.dev');
  const api = launch('node_modules/tsx/dist/cli.mjs', ['apps/server/src/index.ts']);
  const web = launch('node_modules/vite/bin/vite.js', ['--host', '127.0.0.1', '--port', '3000', '--strictPort'], path.join(root, 'apps/web'));
  api.on('exit', code => stop(code || 0));
  web.on('exit', code => stop(code || 0));
});
