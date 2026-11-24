'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface NavItem {
  label: string;
  href: string;
  badge?: string;
}

export interface NavGroup {
  title: string;
  roles?: string[]; // Allowed roles (or all if omitted)
  items: NavItem[];
}

export interface SquareSidebarProps {
  currentRole?: string;
  isSaasAdmin?: boolean;
}

export function SquareSidebar({ currentRole = '', isSaasAdmin = false }: SquareSidebarProps) {
  const pathname = usePathname();

  const navGroups: NavGroup[] = isSaasAdmin
    ? [
        {
          title: 'SAAS CONTROL PLANE',
          items: [
            { label: 'Schools Overview', href: '/saas-admin' },
            { label: 'Audit & Telemetry', href: '/saas-admin/audit' },
          ],
        },
      ]
    : [
        {
          title: 'LEADERSHIP & ADMIN',
          roles: ['SCHOOL_OWNER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'SCHOOL_ADMIN'],
          items: [
            { label: 'Executive Dashboard', href: '/admin/dashboard' },
            { label: 'Student Directory', href: '/admin/students' },
            { label: 'CSV Bulk Import', href: '/admin/students/import' },
            { label: 'Staff Management', href: '/admin/staff' },
            { label: 'Audit Ledger', href: '/admin/audit' },
          ],
        },
        {
          title: 'ACADEMICS & TEACHING',
          roles: ['ACADEMIC_COORDINATOR', 'TEACHER', 'CLASS_TEACHER', 'EXAM_CONTROLLER', 'PRINCIPAL'],
          items: [
            { label: 'Class Roll-Call', href: '/teacher/attendance' },
            { label: 'Exam Marks Grid', href: '/teacher/marks' },
          ],
        },
        {
          title: 'FINANCE & BILLING',
          roles: ['ACCOUNTANT', 'SCHOOL_OWNER', 'SCHOOL_ADMIN'],
          items: [
            { label: 'Cashier Counter', href: '/finance/cashier' },
            { label: 'Fee Structures', href: '/finance/structures' },
          ],
        },
        {
          title: 'PARENT & STUDENT PORTAL',
          roles: ['PARENT', 'STUDENT'],
          items: [
            { label: 'Children Dashboard', href: '/portal/children' },
            { label: 'Fee Invoices', href: '/portal/fees' },
            { label: 'CBSE Report Card', href: '/portal/report-card' },
          ],
        },
      ];

  // Filter groups visible to user's role
  const visibleGroups = navGroups.filter((g) => {
    if (!g.roles) return true;
    if (currentRole === 'SCHOOL_ADMIN' || currentRole === 'SCHOOL_OWNER') return true;
    return g.roles.includes(currentRole);
  });

  return (
    <aside className="w-56 bg-slate-950 border-r border-slate-800 flex flex-col shrink-0 font-mono select-none">
      <div className="py-3 px-4 border-b border-slate-800 text-[10px] text-slate-500 font-bold uppercase tracking-widest">
        NAVIGATION MENU
      </div>

      <nav className="flex-1 py-3 px-2 space-y-4 overflow-y-auto">
        {visibleGroups.map((group, idx) => (
          <div key={idx} className="space-y-1">
            <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`block px-2.5 py-1.5 text-xs rounded-none transition-colors border ${
                      isActive
                        ? 'bg-blue-900/60 border-blue-500 text-white font-bold'
                        : 'border-transparent text-slate-300 hover:bg-slate-900 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span>{item.label}</span>
                      {item.badge && (
                        <span className="text-[9px] bg-slate-800 border border-slate-700 px-1 text-slate-400">
                          {item.badge}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-800 text-[10px] text-slate-500">
        <div>CORE ENGINE: ONLINE</div>
        <div className="text-slate-600">ZERO-PERSISTENT-CACHE</div>
      </div>
    </aside>
  );
}
