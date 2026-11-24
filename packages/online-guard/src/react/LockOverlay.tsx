import React, { useState } from 'react';

export interface LockOverlayProps {
  reason: string;
  onRetry: () => Promise<boolean>;
}

export function LockOverlay({ reason, onRetry }: LockOverlayProps) {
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
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        backdropFilter: 'blur(8px)',
        padding: '1.5rem',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: '#1e293b',
          border: '1px solid #334155',
          borderRadius: '12px',
          padding: '2rem',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
          color: '#f8fafc',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#ef4444',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem auto',
            fontSize: '28px',
          }}
        >
          🔒
        </div>

        <h2
          id="lock-title"
          style={{
            fontSize: '1.375rem',
            fontWeight: 700,
            marginBottom: '0.5rem',
            color: '#ffffff',
          }}
        >
          Zero-Disk Security Lockout
        </h2>

        <p
          style={{
            fontSize: '0.875rem',
            color: '#94a3b8',
            marginBottom: '1.5rem',
            lineHeight: 1.5,
          }}
        >
          In accordance with strict security policies, all student and administrative data has been wiped from memory.
          An active, verified online connection is required to resume access.
        </p>

        <div
          style={{
            backgroundColor: '#0f172a',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1.5rem',
            fontSize: '0.8125rem',
            color: '#f87171',
            textAlign: 'left',
            fontFamily: 'monospace',
            wordBreak: 'break-word',
          }}
        >
          <strong>Status: </strong>
          {reason}
        </div>

        <button
          onClick={handleRetryClick}
          disabled={isRetrying}
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            backgroundColor: isRetrying ? '#475569' : '#2563eb',
            color: '#ffffff',
            fontWeight: 600,
            fontSize: '0.9375rem',
            borderRadius: '8px',
            border: 'none',
            cursor: isRetrying ? 'not-allowed' : 'pointer',
            transition: 'background-color 0.2s',
          }}
        >
          {isRetrying ? 'Verifying Connection...' : 'Retry Verification Now'}
        </button>
      </div>
    </div>
  );
}
