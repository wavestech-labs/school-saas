import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

type LaunchState = 'checking' | 'unavailable';

export function HostedErpLaunchScreen() {
  const [state, setState] = useState<LaunchState>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState('checking');

    void invoke('check_hosted_erp')
      .then(() => {
        if (active) window.location.replace(import.meta.env.VITE_APP_URL);
      })
      .catch(() => {
        if (active) setState('unavailable');
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-10 text-slate-100">
      <section
        role={state === 'unavailable' ? 'alertdialog' : 'status'}
        aria-live="polite"
        aria-labelledby="connection-title"
        className="w-full max-w-lg border border-slate-700 bg-slate-900 p-8 shadow-2xl"
      >
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded bg-blue-600 text-xl font-bold" aria-hidden="true">N</div>
          <div>
            <p className="text-sm font-semibold tracking-wide">NIVEXA SCHOOL ERP</p>
            <p className="text-xs text-slate-400">Online access</p>
          </div>
        </div>

        <h1 id="connection-title" className="text-xl font-semibold">
          {state === 'checking' ? 'Connecting to your school system…' : 'School system is unavailable'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          {state === 'checking'
            ? 'Checking the internet connection and school database.'
            : 'Connect to the internet and make sure the school system is online, then try again.'}
        </p>
        <p className="mt-3 text-sm leading-6 text-slate-400">
          School records stay online. This computer does not save school data for offline use.
        </p>

        {state === 'unavailable' ? (
          <button
            type="button"
            onClick={() => setAttempt((current) => current + 1)}
            className="mt-7 w-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            Try again
          </button>
        ) : (
          <div className="mt-7 h-1 overflow-hidden bg-slate-800" aria-hidden="true">
            <div className="h-full w-1/2 animate-pulse bg-blue-500" />
          </div>
        )}
      </section>
    </main>
  );
}
