'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, PlusCircle, Settings } from 'lucide-react';

export function NavBar() {
  const pathname = usePathname();
  const linkCls = (active: boolean) =>
    `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? 'bg-[#072a5c] text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <img
            src="/report-assets/agency-logo.png"
            alt="Victor Growth Digital Services"
            className="h-9 w-9 object-contain"
          />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-xs font-bold tracking-tight text-[#072a5c] sm:text-sm">
              Victor Growth Digital Services
            </div>
            <div className="truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">
              Search &amp; CRO <span className="font-semibold text-[#00a651]">· Audit CRM</span>
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5">
          <Link href="/" className={linkCls(pathname === '/')}>
            <LayoutDashboard className="h-4 w-4" />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>
          <Link href="/audit/new" className={linkCls(pathname === '/audit/new')}>
            <PlusCircle className="h-4 w-4" />
            <span className="hidden sm:inline">New Audit</span>
          </Link>
          <Link href="/settings" className={linkCls(pathname === '/settings')}>
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Branding</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
