import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
if (args[0] === 'build') {
  let defaultServer;
  try { defaultServer = new URL(process.env.VITE_WAVESEDU_SERVER_URL || ''); } catch { /* fail closed */ }
  if (!defaultServer || defaultServer.protocol !== 'https:' || defaultServer.pathname !== '/' || defaultServer.search || defaultServer.hash || defaultServer.username || defaultServer.password) {
    throw new Error('Set VITE_WAVESEDU_SERVER_URL to the verified production HTTPS origin before building the WavesEdu client installer.');
  }
}
const require = createRequire(import.meta.url);
const cliPath = require.resolve('@tauri-apps/cli/tauri.js');
const result = spawnSync(process.execPath, [cliPath, ...args], {
  cwd: process.cwd(),
  env: { ...process.env },
  stdio: 'inherit',
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
