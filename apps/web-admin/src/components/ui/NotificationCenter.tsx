'use client';

import React, { useEffect } from 'react';

export interface RealNotification {
  id: string;
  notificationType: string;
  priority: string;
  title: string;
  message: string;
  actionHref?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface PendingTask {
  id: string;
  title: string;
  message: string;
  priority: 'HIGH' | 'NORMAL';
  actionHref: string;
}

export interface NotificationFeedResponse {
  notifications: RealNotification[];
  pendingTasks: PendingTask[];
  unreadCount: number;
  totalAttentionCount: number;
}

export function BellSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
      />
    </svg>
  );
}

/**
 * Side Toast Popup: Appears on the right side for 5 seconds when a new real update arrives
 */
export function SideNotificationToast({
  notification,
  onClose,
  onNavigate,
}: {
  notification: RealNotification;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  return (
    <div
      id="side-notification-toast"
      role="status"
      className="fixed bottom-5 right-5 z-50 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 shadow-2xl p-4 flex items-start gap-3 animate-in slide-in-from-right-5 duration-200"
    >
      <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
        <BellSvg className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
            {notification.title}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xs"
            aria-label="Dismiss notification toast"
          >
            ✕
          </button>
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-snug">
          {notification.message}
        </p>
        {notification.actionHref && (
          <button
            type="button"
            onClick={() => {
              onNavigate(notification.actionHref!);
              onClose();
            }}
            className="mt-2 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Open Module &rarr;
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Login Alert Popup: Automatically raised on login when there are real important notifications or pending tasks
 */
export function LoginNotificationModal({
  notifications,
  pendingTasks,
  onClose,
  onNavigate,
  onMarkAllRead,
}: {
  notifications: RealNotification[];
  pendingTasks: PendingTask[];
  onClose: () => void;
  onNavigate: (href: string) => void;
  onMarkAllRead: () => void;
}) {
  const unread = notifications.filter((n) => !n.isRead);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      id="login-notification-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-notification-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 font-sans"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <BellSvg className="w-4 h-4" />
            </div>
            <div>
              <h2 id="login-notification-title" className="text-sm font-extrabold text-slate-900 dark:text-white">
                Important Notifications & Pending Tasks
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {pendingTasks.length} pending task(s) &bull; {unread.length} unread update(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition"
            aria-label="Close login notifications"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {pendingTasks.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Pending Operational Tasks ({pendingTasks.length})
              </h3>
              {pendingTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{task.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{task.message}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate(task.actionHref);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shrink-0 transition"
                  >
                    Resolve &rarr;
                  </button>
                </div>
              ))}
            </div>
          )}

          {unread.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Recent Unread Updates ({unread.length})
              </h3>
              {unread.slice(0, 5).map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</div>
                  </div>
                  {n.actionHref && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate(n.actionHref!);
                      }}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                    >
                      View &rarr;
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/50">
          {unread.length > 0 ? (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600"
            >
              Mark all updates read
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Slide-Over Notification Center Drawer (Opened from Navbar Bell or Sidebar Bell)
 */
export function NotificationDrawer({
  notifications,
  pendingTasks,
  onClose,
  onNavigate,
  onMarkRead,
  onMarkAllRead,
}: {
  notifications: RealNotification[];
  pendingTasks: PendingTask[];
  onClose: () => void;
  onNavigate: (href: string) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notification-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm font-sans"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        id="notification-center-drawer"
        className="relative w-full max-w-md h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col z-10"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellSvg className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 id="notification-drawer-title" className="text-sm font-extrabold text-slate-900 dark:text-white">
              Notifications & Pending Tasks
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition"
              aria-label="Close notification center"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Pending Tasks ({pendingTasks.length})
            </h3>
            {pendingTasks.length === 0 ? (
              <p className="text-xs text-slate-500">All operational tasks are up to date.</p>
            ) : (
              pendingTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/30 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{task.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{task.message}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate(task.actionHref);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shrink-0"
                  >
                    Action &rarr;
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              System & Activity Notifications ({notifications.length})
            </h3>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500">No notifications recorded yet.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border transition ${
                    n.isRead
                      ? 'border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-75'
                      : 'border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</span>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(n.id)}
                        className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[10px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                    {n.actionHref && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate(n.actionHref!);
                        }}
                        className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Open &rarr;
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
