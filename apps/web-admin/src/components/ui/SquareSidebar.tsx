'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BellSvg } from './NotificationCenter';

export interface NavItem {
  label: string;
  href: string;
  badge?: string;
  icon?: string;
}

export interface NavGroup {
  title: string;
  roles?: string[];
  items: NavItem[];
}

export interface SquareSidebarProps {
  currentRole?: string;
  isSaasAdmin?: boolean;
  schoolName?: string;
  schoolLogoUrl?: string | null;
  userEmail?: string;
  userAvatarUrl?: string | null;
  onLogout?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  notificationCount?: number;
  onOpenNotifications?: () => void;
}

export function SquareSidebar({
  currentRole = '',
  isSaasAdmin = false,
  schoolName,
  schoolLogoUrl,
  userEmail,
  userAvatarUrl,
  onLogout,
  mobileOpen = false,
  onCloseMobile,
  notificationCount = 0,
  onOpenNotifications,
}: SquareSidebarProps) {
  const pathname = usePathname();

  const isInsideSchool =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/finance') ||
    pathname.startsWith('/teacher') ||
    pathname.startsWith('/portal') ||
    pathname.startsWith('/profile');

  const schoolNavGroups: NavGroup[] = [
    {
      title: 'OVERVIEW',
      roles: ['SCHOOL_OWNER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'SCHOOL_ADMIN', 'ADMISSION_OFFICER'],
      items: [
        { label: 'Dashboard', href: '/admin/dashboard', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
      ],
    },
    {
      title: 'STUDENTS & ENROLLMENT',
      roles: ['SCHOOL_OWNER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'SCHOOL_ADMIN', 'ADMISSION_OFFICER'],
      items: [
        { label: 'Student Directory', href: '/admin/students', icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z' },
        { label: 'CSV Bulk Import', href: '/admin/students/import', icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12' },
        { label: 'Class Promotion', href: '/admin/students/promote', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
        { label: 'ID Cards Center', href: '/admin/id-cards', icon: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2' },
      ],
    },
    {
      title: 'STAFF & ACADEMICS',
      roles: ['SCHOOL_OWNER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'SCHOOL_ADMIN', 'ACADEMIC_COORDINATOR', 'TEACHER', 'CLASS_TEACHER', 'EXAM_CONTROLLER'],
      items: [
        { label: 'Staff Management', href: '/admin/staff', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z' },
        { label: 'Staff Bulk Import', href: '/admin/staff/import', icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12' },
        { label: 'Faculty Mapping', href: '/admin/staff/mapping', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
        { label: 'Class Roll-Call', href: '/teacher/attendance', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
        { label: 'Exam Marks Grid', href: '/teacher/marks', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
        { label: 'Homework Share', href: '/teacher/homework', icon: 'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z' },
      ],
    },
    {
      title: 'FINANCE & BILLING',
      roles: ['ACCOUNTANT', 'SCHOOL_OWNER', 'SCHOOL_ADMIN'],
      items: [
        { label: 'Cashier Counter', href: '/finance/cashier', icon: 'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z' },
        { label: 'Fee Structures', href: '/finance/structures', icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z' },
      ],
    },
    {
      title: 'SCHOOL & COMPLIANCE',
      roles: ['SCHOOL_OWNER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'SCHOOL_ADMIN'],
      items: [
        { label: 'Notice Board', href: '/admin/notices', icon: 'M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z' },
        { label: 'School Profile & Logo', href: '/admin/school-profile', icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4' },
        { label: 'Audit Ledger', href: '/admin/audit', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
      ],
    },
    {
      title: 'PORTAL & ACADEMICS',
      roles: ['PARENT', 'STUDENT'],
      items: [
        { label: 'Children Dashboard', href: '/portal/children', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z' },
        { label: 'Fee Invoices', href: '/portal/fees', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
        { label: 'CBSE Report Card', href: '/portal/report-card', icon: 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253' },
      ],
    },
  ];

  const navGroups: NavGroup[] =
    isSaasAdmin && !isInsideSchool
      ? [
          {
            title: 'SAAS CONTROL PLANE',
            items: [
              {
                label: 'Schools Overview',
                href: '/saas-admin',
                icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
              },
            ],
          },
        ]
      : [
          ...(isSaasAdmin
            ? [
                {
                  title: 'SUPER ADMIN ACCESS',
                  items: [
                    {
                      label: '← SaaS Control Plane',
                      href: '/saas-admin',
                      badge: 'ROOT',
                      icon: 'M10 19l-7-7m0 0l7-7m-7 7h18',
                    },
                  ],
                },
              ]
            : []),
          ...schoolNavGroups,
        ];

  const visibleGroups = navGroups.filter((g) => {
    if (isSaasAdmin) return true;
    if (!g.roles) return true;
    if (currentRole === 'SCHOOL_ADMIN' || currentRole === 'SCHOOL_OWNER') return true;
    return g.roles.includes(currentRole);
  });

  const userInitials = userEmail
    ? userEmail.substring(0, 2).toUpperCase()
    : 'US';

  const userDisplayName = userEmail ? userEmail.split('@')[0] : 'Authorized User';
  const effectiveRole = isSaasAdmin
    ? 'Super Admin'
    : (currentRole || 'School Admin').replace(/_/g, ' ');

  const handleLinkClick = () => {
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  return (
    <>
      {/* Mobile Drawer Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 md:hidden transition-opacity duration-200"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar Element (Fixed pinned on desktop, off-canvas sliding drawer on mobile) */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 md:static md:z-20
          w-64 h-full flex flex-col shrink-0 font-sans select-none
          bg-gradient-to-b from-[#0b1e4c] via-[#08173d] to-[#050f28] text-white
          border-r border-blue-950/60 shadow-xl
          transition-transform duration-200 ease-in-out
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
          ${!mobileOpen ? 'hidden md:flex' : 'flex'}
        `}
      >
        {/* Top Platform Identity (Active Tenant School Logo & Name live cleanly in Top Header) */}
        <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <img src="/wavesedu-logo.png" alt="WavesEdu" className="h-10 w-10 rounded-xl object-cover shadow-md shadow-blue-500/20 shrink-0" />
            <div className="overflow-hidden">
              <h2 className="font-semibold text-[15px] tracking-tight text-white truncate leading-snug">
                WavesEdu
              </h2>
              <span className="text-[10px] font-medium text-blue-100/70 block truncate">
                by Waves Technology
              </span>
              <span className="text-[11px] font-medium text-blue-200/80 uppercase tracking-wider block truncate">
                {schoolName ? 'School Portal' : 'Enterprise Cloud'}
              </span>
            </div>
          </div>

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
              aria-label="Close navigation"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Nav Groups (Internal independent scrolling if height is small) */}
        <nav className="flex-1 py-4 px-3 space-y-5 overflow-y-auto custom-scrollbar">
          {/* Sidebar Notification & Pending Tasks Trigger */}
          {onOpenNotifications && (
            <button
              id="sidebar-notification-btn"
              type="button"
              onClick={() => {
                onOpenNotifications();
                handleLinkClick();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-xl text-slate-200 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition"
            >
              <BellSvg className="w-4 h-4 shrink-0 text-amber-400" />
              <span className="flex-1 text-left truncate">Notifications & Tasks</span>
              {notificationCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-rose-600 text-white">
                  {notificationCount > 99 ? '99+' : notificationCount}
                </span>
              )}
            </button>
          )}

          {visibleGroups.map((group, idx) => (
            <div key={idx} className="space-y-1">
              <div className="px-3 py-1 text-[10px] font-bold text-slate-400/80 uppercase tracking-wider">
                {group.title}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={handleLinkClick}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center gap-3 px-3.5 py-2 text-sm rounded-xl transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-blue-400/40 ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 font-semibold'
                          : 'text-slate-300 font-medium hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {item.icon && (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-4 h-4 shrink-0 opacity-90"
                        >
                          <path d={item.icon} />
                        </svg>
                      )}
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span className="text-[9px] bg-white/15 px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider text-white">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Real Authenticated User Profile (Clickable -> /profile for every role) */}
        <div className="p-3 border-t border-white/10 bg-[#040d24]/60 shrink-0">
          <Link
            id="sidebar-profile-link"
            href="/profile"
            onClick={handleLinkClick}
            className={`p-2.5 border rounded-xl flex items-center justify-between gap-2.5 overflow-hidden transition ${
              pathname === '/profile'
                ? 'bg-blue-600/30 border-blue-400/50'
                : 'bg-white/5 hover:bg-white/10 border-white/10'
            }`}
          >
            <div className="flex items-center gap-2.5 overflow-hidden">
              {userAvatarUrl ? (
                <img
                  id="sidebar-user-avatar"
                  src={userAvatarUrl}
                  alt={userDisplayName}
                  className="w-8 h-8 rounded-lg object-cover border border-white/20 shadow-sm shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-xs text-white shadow-sm shrink-0">
                  {userInitials}
                </div>
              )}
              <div className="overflow-hidden">
                <span
                  className="text-xs font-bold text-white block leading-tight truncate"
                  title={userEmail || userDisplayName}
                >
                  {userDisplayName}
                </span>
                <span className="text-[10px] text-emerald-400 font-semibold block capitalize truncate">
                  {effectiveRole}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-bold text-blue-300 shrink-0">Profile &rarr;</span>
          </Link>
        </div>
      </aside>
    </>
  );
}
