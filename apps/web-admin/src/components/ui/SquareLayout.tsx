'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth } from '@/lib/api';
import { SquareHeader, UserSession } from './SquareHeader';
import { SquareSidebar } from './SquareSidebar';
import {
  LoginNotificationModal,
  NotificationDrawer,
  NotificationFeedResponse,
  PendingTask,
  RealNotification,
  SideNotificationToast,
} from './NotificationCenter';

export interface SquareLayoutProps {
  session: UserSession | null;
  onLogout: () => void;
  onSwitchSchool?: (schoolId: string) => void;
  children: React.ReactNode;
  mainClassName?: string;
}

export function SquareLayout({
  session,
  onLogout,
  onSwitchSchool,
  children,
  mainClassName,
}: SquareLayoutProps) {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Real School Branding & User Avatar (reflected across Header, Sidebar & all portals)
  const [schoolBranding, setSchoolBranding] = useState<{ name?: string | null; logoUrl?: string | null }>({});
  const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(null);

  const fetchBranding = useCallback(async () => {
    if (session?.schoolId) {
      try {
        const res = await fetchWithAuth<{ school?: { name?: string; logoUrl?: string | null } }>('/v1/school/profile');
        if (res.school) {
          setSchoolBranding({ name: res.school.name, logoUrl: res.school.logoUrl || null });
        }
      } catch {
        // Ignore if user has no active school context
      }
    }
    if (session?.email) {
      try {
        const res = await fetchWithAuth<{ profile?: { avatarUrl?: string | null }; user?: { avatarUrl?: string | null } }>('/v1/profile');
        const avatar = res.profile?.avatarUrl ?? res.user?.avatarUrl ?? null;
        setUserAvatarUrl(avatar);
      } catch {
        // Ignore
      }
    }
  }, [session?.schoolId, session?.email]);

  useEffect(() => {
    fetchBranding();
    const onUpdated = () => {
      fetchBranding();
    };
    window.addEventListener('school-branding-updated', onUpdated);
    return () => window.removeEventListener('school-branding-updated', onUpdated);
  }, [fetchBranding]);

  // Real Notification & Pending Tasks State
  const [notifications, setNotifications] = useState<RealNotification[]>([]);
  const [pendingTasks, setPendingTasks] = useState<PendingTask[]>([]);
  const [totalAttentionCount, setTotalAttentionCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [sideToast, setSideToast] = useState<RealNotification | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const knownIdsRef = useRef<Set<string> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSideToast = useCallback((notif: RealNotification) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setSideToast(notif);
    toastTimerRef.current = setTimeout(() => {
      setSideToast(null);
    }, 5000);
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!session?.schoolId) return;
    try {
      const feed = await fetchWithAuth<NotificationFeedResponse>('/v1/school/notifications');
      const incoming = feed.notifications || [];
      setNotifications(incoming);
      setPendingTasks(feed.pendingTasks || []);
      setTotalAttentionCount(feed.totalAttentionCount || 0);

      // 1. On first load of a login session, raise Login Popup if there are important notifications or pending tasks
      if (knownIdsRef.current === null) {
        knownIdsRef.current = new Set(incoming.map((n) => n.id));
        const sessionKey = `login_notif_shown_${session.email}_${session.schoolId}`;
        const alreadyShown = typeof window !== 'undefined' && sessionStorage.getItem(sessionKey) === '1';

        if (!alreadyShown && (feed.pendingTasks.length > 0 || feed.unreadCount > 0)) {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(sessionKey, '1');
          }
          setLoginModalOpen(true);
        }
      } else {
        // 2. On subsequent polls/updates, show a 5-second side toast for any brand-new unread notification
        const brandNew = incoming.find((n) => !n.isRead && !knownIdsRef.current!.has(n.id));
        incoming.forEach((n) => knownIdsRef.current!.add(n.id));
        if (brandNew) {
          showSideToast(brandNew);
        }
      }
    } catch {
      // Fail silently on background poll without fabricating notifications
    }
  }, [session?.schoolId, session?.email, showSideToast]);

  useEffect(() => {
    if (!session?.schoolId) return;
    fetchNotifications();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchNotifications();
    }, 60_000);
    return () => {
      clearInterval(interval);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [session?.schoolId, fetchNotifications]);

  const handleMarkRead = async (id: string) => {
    setActionError(null);
    try {
      await fetchWithAuth(`/v1/school/notifications/${id}/read`, { method: 'POST', body: '{}' });
      await fetchNotifications();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark notification as read.');
    }
  };

  const handleMarkAllRead = async () => {
    setActionError(null);
    try {
      await fetchWithAuth('/v1/school/notifications/read-all', { method: 'POST', body: '{}' });
      await fetchNotifications();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark notifications as read.');
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#f4f7fc] dark:bg-[#091124] font-sans text-slate-900 dark:text-slate-100 transition-colors">
      {/* 1. Static Top Header (Strictly non-scrolling) */}
      <div className="no-print shrink-0 w-full z-30">
        <SquareHeader
          session={session}
          schoolLogoUrl={schoolBranding.logoUrl}
          resolvedSchoolName={schoolBranding.name}
          onLogout={onLogout}
          onSwitchSchool={onSwitchSchool}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          isMobileMenuOpen={mobileMenuOpen}
          notificationCount={totalAttentionCount}
          onOpenNotifications={() => setDrawerOpen(true)}
        />
      </div>

      {/* 2. Body Viewport Split: Pinned Sidebar + Independent Scrolling Main */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        <div className="no-print shrink-0 h-full">
          <SquareSidebar
            currentRole={session?.role}
            isSaasAdmin={session?.isSaasAdmin}
            schoolName={schoolBranding.name || session?.schoolName}
            schoolLogoUrl={schoolBranding.logoUrl}
            userEmail={session?.email}
            userAvatarUrl={userAvatarUrl}
            onLogout={onLogout}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
            notificationCount={totalAttentionCount}
            onOpenNotifications={() => setDrawerOpen(true)}
          />
        </div>

        {/* 3. Main Content Canvas (The ONLY scrolling region) */}
        <main
          className={
            mainClassName !== undefined
              ? mainClassName
              : 'flex-1 overflow-y-auto min-w-0 min-h-0 custom-scrollbar p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6'
          }
        >
          {children}
        </main>
      </div>

      {/* 4. Login Popup for Important Notifications & Pending Tasks */}
      {loginModalOpen && (
        <LoginNotificationModal
          notifications={notifications}
          pendingTasks={pendingTasks}
          onClose={() => setLoginModalOpen(false)}
          onNavigate={(href) => router.push(href)}
          onMarkAllRead={handleMarkAllRead}
        />
      )}

      {/* 5. Slide-Over Notification Center Drawer */}
      {drawerOpen && (
        <NotificationDrawer
          notifications={notifications}
          pendingTasks={pendingTasks}
          onClose={() => setDrawerOpen(false)}
          onNavigate={(href) => router.push(href)}
          onMarkRead={handleMarkRead}
          onMarkAllRead={handleMarkAllRead}
        />
      )}

      {/* 6. 5-Second Auto-Dismiss Side Toast for New Updates */}
      {sideToast && (
        <SideNotificationToast
          notification={sideToast}
          onClose={() => setSideToast(null)}
          onNavigate={(href) => router.push(href)}
        />
      )}

      {/* 7. Non-Silent Error Toast for Notification Actions */}
      {actionError && (
        <div
          role="alert"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] max-w-md w-[calc(100%-2rem)] rounded-2xl border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/95 px-4 py-3 text-xs font-medium text-rose-800 dark:text-rose-200 shadow-lg flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="font-bold text-rose-600 hover:text-rose-900 dark:text-rose-300 dark:hover:text-white shrink-0"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
