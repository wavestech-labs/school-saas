import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

type LaunchState = 'loading' | 'ready' | 'checking' | 'saving' | 'error';
const defaultServerUrl = import.meta.env.VITE_WAVESEDU_SERVER_URL?.trim() || '';

function messageFor(error: unknown): string {
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : '';
  if (message.includes('ADMIN_REQUIRED')) return 'Changing the WavesEdu server requires Windows administrator access. Close the app, relaunch it with Run as administrator, and try again.';
  if (message.includes('UNVERIFIED_SERVER')) return 'This address did not verify as a ready WavesEdu server. No sign-in details were sent.';
  if (message.includes('CONNECTION_FAILED')) return 'WavesEdu could not reach this address, or Windows does not trust its HTTPS certificate. Check the server and network, then retry.';
  if (message.includes('SERVICE_NOT_READY')) return 'The address responded, but the WavesEdu service or database is not ready.';
  if (message.includes('Use HTTPS')) return 'School LAN and cloud servers must use trusted HTTPS. Plain HTTP is allowed only for localhost.';
  return message || 'WavesEdu could not verify the server. No sign-in details were sent.';
}

function loginUrl(origin: string): string {
  return new URL('/login', origin).toString();
}

export function HostedErpLaunchScreen() {
  const [state, setState] = useState<LaunchState>('loading');
  const [serverUrl, setServerUrl] = useState('');
  const [savedServerUrl, setSavedServerUrl] = useState<string | null>(null);
  const [verifiedServerUrl, setVerifiedServerUrl] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void invoke<string | null>('load_server_url')
      .then((url) => {
        if (!active) return;
        setSavedServerUrl(url);
        setServerUrl(url || defaultServerUrl);
        setEditing(!url);
        setState('ready');
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(messageFor(reason));
        setEditing(true);
        setState('error');
      });
    return () => { active = false; };
  }, []);

  const verifyServer = async () => {
    setError('');
    setState('checking');
    try {
      const origin = await invoke<string>('verify_server_url', { serverUrl: serverUrl.trim() });
      setVerifiedServerUrl(origin);
      setServerUrl(origin);
      setError('');
      setState('ready');
    } catch (reason) {
      setVerifiedServerUrl(null);
      setError(messageFor(reason));
      setState('error');
    }
  };

  const openSavedServer = async () => {
    setError('');
    setState('checking');
    try {
      const origin = await invoke<string>('verify_server_url', { serverUrl: (savedServerUrl || '').trim() });
      window.location.replace(loginUrl(origin));
    } catch (reason) {
      setError(messageFor(reason));
      setState('error');
    }
  };

  const saveVerifiedServer = async () => {
    if (!verifiedServerUrl || verifiedServerUrl !== serverUrl.trim()) {
      setError('Verify the server again before saving it.');
      return;
    }
    // A release's built-in HTTPS server is immutable application configuration;
    // opening it on first run needs no elevation or machine-wide write.
    if (!savedServerUrl && verifiedServerUrl === defaultServerUrl) {
      window.location.replace(loginUrl(verifiedServerUrl));
      return;
    }
    setError('');
    setState('saving');
    try {
      const origin = await invoke<string>('save_server_url', { serverUrl: verifiedServerUrl });
      window.location.replace(loginUrl(origin));
    } catch (reason) {
      setError(messageFor(reason));
      setState('error');
    }
  };

  const beginChange = () => {
    setServerUrl(savedServerUrl || '');
    setVerifiedServerUrl(null);
    setEditing(true);
    setError('');
    setState('ready');
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-10 text-slate-100">
      <section
        role={state === 'loading' || state === 'checking' || state === 'saving' ? 'status' : 'region'}
        aria-live="polite"
        aria-labelledby="connection-title"
        className="w-full max-w-lg border border-slate-700 bg-slate-900 p-8 shadow-2xl"
      >
        <div className="mb-6 flex items-center gap-3">
          <img src="/wavesedu-logo.png" alt="WavesEdu" className="h-11 w-11 rounded object-cover" />
          <div>
            <p className="text-sm font-semibold tracking-wide">WAVESEDU</p>
            <p className="text-xs text-slate-400">by Waves Technology</p>
          </div>
        </div>

        <h1 id="connection-title" className="text-xl font-semibold">
          {state === 'loading' ? 'Loading server settings…'
            : state === 'checking' ? 'Verifying WavesEdu server…'
              : state === 'saving' ? 'Saving verified server…'
                : editing ? 'Connect this computer to WavesEdu' : 'WavesEdu server is configured'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          Server verification completes before WavesEdu opens sign-in. The verification request sends no login credentials.
        </p>

        {editing ? (
          <div className="mt-6">
            <label htmlFor="server-origin" className="mb-2 block text-sm font-medium">WavesEdu server address</label>
            <input
              id="server-origin"
              type="url"
              autoComplete="url"
              value={serverUrl}
              onChange={(event) => { setServerUrl(event.target.value); setVerifiedServerUrl(null); }}
              placeholder="https://school.example.edu"
              className="w-full border border-slate-600 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-blue-400"
              disabled={state === 'saving' || state === 'checking'}
            />
            <p className="mt-2 text-xs leading-5 text-slate-400">For a school LAN or cloud server, use HTTPS with a certificate trusted by Windows. HTTP works only on localhost.</p>
          </div>
        ) : savedServerUrl ? (
          <div className="mt-6 rounded border border-slate-700 bg-slate-950 px-3 py-3">
            <p className="text-xs text-slate-400">Saved server</p>
            <p className="mt-1 break-all font-mono text-sm">{savedServerUrl}</p>
          </div>
        ) : null}

        {error && <p role="alert" className="mt-4 border border-rose-700 bg-rose-950/60 p-3 text-sm leading-5 text-rose-200">{error}</p>}
        {verifiedServerUrl && editing && <p role="status" className="mt-4 border border-emerald-700 bg-emerald-950/60 p-3 text-sm leading-5 text-emerald-200">WavesEdu server verified. {verifiedServerUrl === defaultServerUrl && !savedServerUrl ? 'Connect without changing Windows settings.' : 'Saving a server change requires Windows administrator access.'}</p>}

        <div className="mt-6 flex flex-col gap-3">
          {editing ? (
            <>
              {!verifiedServerUrl ? (
                <button
                  type="button"
                  disabled={!serverUrl.trim() || state === 'saving' || state === 'checking' || state === 'loading'}
                  onClick={() => void verifyServer()}
                  className="w-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Verify server address
                </button>
              ) : (
                <button
                  type="button"
                  disabled={state === 'saving' || state === 'checking'}
                  onClick={() => void saveVerifiedServer()}
                  className="w-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {!savedServerUrl && verifiedServerUrl === defaultServerUrl ? 'Connect to the WavesEdu server' : 'Save verified server and open WavesEdu'}
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={state === 'loading' || state === 'checking' || state === 'saving'}
                onClick={() => void openSavedServer()}
                className="w-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {state === 'error' ? 'Retry server verification' : 'Verify and open WavesEdu'}
              </button>
              <button type="button" onClick={beginChange} className="w-full border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-800">
                Change server (Windows administrator required)
              </button>
            </>
          )}
          {editing && savedServerUrl && (
            <button type="button" onClick={() => { setServerUrl(savedServerUrl); setVerifiedServerUrl(null); setEditing(false); setState('ready'); setError(''); }} className="w-full border border-slate-700 px-4 py-3 text-sm text-slate-300 hover:bg-slate-800">
              Cancel server change
            </button>
          )}
        </div>

        <p className="mt-6 text-xs leading-5 text-slate-400">School records remain on the server. WavesEdu blocks access when the server cannot be verified; it does not enable offline editing.</p>
      </section>
    </main>
  );
}
