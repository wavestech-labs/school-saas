import React, { useState } from 'react';
import type { ConnectionState } from '../state-machine.js';

export interface LockOverlayProps {
  reason: string;
  connectionState?: ConnectionState;
  onRetry: () => Promise<boolean>;
}

export function LockOverlay({ reason, connectionState = 'SERVER_UNAVAILABLE', onRetry }: LockOverlayProps) {
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetryClick = async () => {
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(15, 23, 42, 0.98)',
        backdropFilter: 'none',
        padding: '1.5rem',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          backgroundColor: '#0f172a',
          border: '2px solid #ef4444',
          borderRadius: '0px',
          padding: '2rem',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.8)',
          color: '#f8fafc',
          textAlign: 'left',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #334155',
            paddingBottom: '0.75rem',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ color: '#ef4444', fontSize: '1.25rem' }}>■</span>
            <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              SECURITY BARRIER
            </span>
          </div>
          <span
            style={{
              fontFamily: 'monospace',
              fontSize: '0.75rem',
              backgroundColor: '#1e293b',
              border: '1px solid #475569',
              padding: '0.2rem 0.5rem',
              color: '#fca5a5',
            }}
          >
            {connectionState}
          </span>
        </div>

        <h2
          id="lock-title"
          style={{
            fontSize: '1.125rem',
            fontWeight: 700,
            marginBottom: '0.5rem',
            color: '#ffffff',
            textTransform: 'uppercase',
            letterSpacing: '0.025em',
          }}
        >
          Protected Session Locked
        </h2>

        <p
          style={{
            fontSize: '0.8125rem',
            color: '#94a3b8',
            marginBottom: '1.25rem',
            lineHeight: 1.5,
          }}
        >
          In accordance with strict online-only security policies, in-memory student records and sensitive administrative caches have been purged. Backend connectivity and credentials must be re-verified before records can be accessed.
        </p>

        <div
          style={{
            backgroundColor: '#020617',
            border: '1px solid #334155',
            borderRadius: '0px',
            padding: '0.75rem 1rem',
            marginBottom: '1.5rem',
            fontSize: '0.75rem',
            color: '#f87171',
            fontFamily: 'monospace',
            wordBreak: 'break-word',
          }}
        >
          <div><strong>DIAGNOSTIC:</strong> {reason}</div>
          <div style={{ marginTop: '0.25rem', color: '#64748b' }}>
            STATE: {connectionState} • DISK_PII_PURGED: TRUE
          </div>
        </div>

        <button
          onClick={handleRetryClick}
          disabled={isRetrying}
          style={{
            width: '100%',
            padding: '0.65rem 1rem',
            backgroundColor: isRetrying ? '#334155' : '#1e3a8a',
            color: '#ffffff',
            fontWeight: 600,
            fontSize: '0.8125rem',
            borderRadius: '0px',
            border: '1px solid #3b82f6',
            cursor: isRetrying ? 'not-allowed' : 'pointer',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontFamily: 'monospace',
          }}
        >
          {isRetrying ? 'Re-Verifying Credentials...' : 'Verify & Unlock Session'}
        </button>
      </div>
    </div>
  );
}
