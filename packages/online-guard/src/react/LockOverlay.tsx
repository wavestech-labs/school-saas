import React, { useState } from 'react';
import type { ConnectionState } from '../state-machine.js';

export interface LockOverlayProps {
  connectionState?: ConnectionState;
  onRetry: () => Promise<boolean>;
}

const lockCopy: Record<ConnectionState, { title: string; message: string; retry: string }> = {
  CONNECTED: {
    title: 'Connection restored',
    message: 'The school system is available again.',
    retry: 'Continue',
  },
  NETWORK_UNAVAILABLE: {
    title: 'Internet connection lost',
    message: 'Reconnect to the internet, then try again. School records are not saved on this computer.',
    retry: 'Try again',
  },
  SERVER_UNAVAILABLE: {
    title: 'School system unavailable',
    message: 'The school website or database is not responding. Wait a moment, then try again.',
    retry: 'Try again',
  },
  AUTHENTICATION_REQUIRED: {
    title: 'Please sign in again',
    message: 'Your sign-in needs to be checked again before you can continue.',
    retry: 'Check sign-in',
  },
  ACCESS_REVOKED: {
    title: 'Access is unavailable',
    message: 'Your account no longer has access to this school system. Contact your school administrator.',
    retry: 'Check access',
  },
  SESSION_EXPIRED: {
    title: 'Please sign in again',
    message: 'Your sign-in has expired. Sign in again to continue.',
    retry: 'Sign in again',
  },
  VERIFICATION_PENDING: {
    title: 'Checking the connection',
    message: 'Please wait while the school system checks your access.',
    retry: 'Check again',
  },
};

export function LockOverlay({ connectionState = 'SERVER_UNAVAILABLE', onRetry }: LockOverlayProps) {
  const [isRetrying, setIsRetrying] = useState(false);
  const copy = lockCopy[connectionState];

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
            <span aria-hidden="true" style={{ color: '#f87171', fontSize: '1.25rem' }}>●</span>
            <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>NIVEXA SCHOOL ERP</span>
          </div>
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
          {copy.title}
        </h2>

        <p
          style={{
            fontSize: '0.8125rem',
            color: '#94a3b8',
            marginBottom: '1.25rem',
            lineHeight: 1.5,
          }}
        >
          {copy.message}
        </p>

        <p style={{ fontSize: '0.8125rem', color: '#94a3b8', marginBottom: '1.5rem', lineHeight: 1.5 }}>
          Your school information stays online. This computer does not keep an offline copy.
        </p>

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
          {isRetrying ? 'Checking…' : copy.retry}
        </button>
      </div>
    </div>
  );
}
