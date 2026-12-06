import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { isIP } from 'node:net';

const args = process.argv.slice(2);
const env = { ...process.env };

if (args[0] === 'build') {
  const configuredAppUrl = env.VITE_APP_URL?.trim();
  if (!configuredAppUrl) {
    throw new Error('Set VITE_APP_URL to the dedicated HTTPS school ERP website before packaging the Windows app.');
  }

  let appOrigin;
  try {
    const appUrl = new URL(configuredAppUrl);
    const hostname = appUrl.hostname.replace(/^\[|\]$/g, '');
    if (
      appUrl.protocol !== 'https:' || appUrl.username || appUrl.password || appUrl.pathname !== '/' ||
      appUrl.search || appUrl.hash || isIP(hostname) || /(^|\.)localhost$|\.local$/i.test(hostname)
    ) {
      throw new Error();
    }
    appOrigin = appUrl.origin;
  } catch {
    throw new Error('VITE_APP_URL must be the bare HTTPS origin of the school ERP website, such as https://school.example.com.');
  }

  // The packaged app starts from its bundled connection screen, checks the
  // configured service, then opens the hosted ERP. Grant only the readiness
  // check to the bundled page; hosted remote pages receive no native access.
  env.TAURI_CONFIG = JSON.stringify({
    app: {
      security: {
        capabilities: [{
          identifier: 'local-hosted-erp-readiness',
          windows: ['main'],
          local: true,
          permissions: ['allow-check-hosted-erp'],
        }, {
          identifier: 'hosted-erp-no-native-access',
          windows: ['main'],
          local: false,
          remote: { urls: [appOrigin] },
          permissions: [],
        }],
      },
    },
  });
}

const require = createRequire(import.meta.url);
const cliPath = require.resolve('@tauri-apps/cli/tauri.js');
const result = spawnSync(process.execPath, [cliPath, ...args], {
  cwd: process.cwd(),
  env,
  stdio: 'inherit',
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
