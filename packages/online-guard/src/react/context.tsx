import React, { createContext, useContext, useEffect, useState } from 'react';
import { OnlineGuardManager, GuardState } from '../state-machine.js';
import { LockOverlay } from './LockOverlay.js';

interface OnlineGuardContextValue extends GuardState {
  isLocked: boolean;
  retry: () => Promise<boolean>;
  lock: (reason: string) => void;
  unlock: () => void;
}

const OnlineGuardContext = createContext<OnlineGuardContextValue | null>(null);

export interface OnlineGuardProviderProps {
  manager: OnlineGuardManager;
  children: React.ReactNode;
  showOverlay?: boolean;
}

export function OnlineGuardProvider({
  manager,
  children,
  showOverlay = true,
}: OnlineGuardProviderProps) {
  const [state, setState] = useState<GuardState>(() => manager.getState());

  useEffect(() => {
    // Subscribe to state machine updates
    const unsubscribe = manager.subscribe((newState) => {
      setState(newState);
    });

    // Start background heartbeat
    manager.startHeartbeat();

    // Browser lifecycle event bindings
    const handleFocus = () => {
      manager.verifyNow();
    };

    const handleOnline = () => {
      manager.verifyNow();
    };

    const handleOffline = () => {
      manager.lock('Internet connection disconnected');
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    return () => {
      unsubscribe();
      manager.stopHeartbeat();
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, [manager]);

  const value: OnlineGuardContextValue = {
    ...state,
    isLocked: state.status === 'LOCKED',
    retry: () => manager.verifyNow(),
    lock: (reason: string) => manager.lock(reason),
    unlock: () => manager.unlock(),
  };

  const isLoginRoute = typeof window !== 'undefined' && window.location.pathname === '/login';

  return (
    <OnlineGuardContext.Provider value={value}>
      {children}
      {showOverlay && !isLoginRoute && state.status === 'LOCKED' && (
        <LockOverlay
          reason={state.reason || 'Connection lost or session unverified'}
          connectionState={state.connectionState}
          onRetry={() => manager.verifyNow()}
        />
      )}
    </OnlineGuardContext.Provider>
  );
}

export function useOnlineGuard(): OnlineGuardContextValue {
  const context = useContext(OnlineGuardContext);
  if (!context) {
    throw new Error('useOnlineGuard must be used within an OnlineGuardProvider');
  }
  return context;
}
