import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  Building2,
  FileCheck2,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Presentation,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Layout: React.FC = () => {
  const {
    lang,
    toggleLang,
    t,
    user,
    logout,
    organizations,
    activeOrg,
    setActiveOrgId,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const roleLabel =
    user?.role === 'super_admin'
      ? lang === 'ar'
        ? 'مدير عام'
        : 'Super Admin'
      : user?.role === 'admin'
      ? lang === 'ar'
        ? 'مدير'
        : 'Admin'
      : lang === 'ar'
      ? 'مُصدر شهادات'
      : 'Issuer';

  const navItems = [
    { to: '/', label: t('navDashboard'), icon: LayoutDashboard, end: true },
    { to: '/certificates', label: t('navCertificates'), icon: Award },
    { to: '/templates', label: t('navTemplates'), icon: Palette },
    { to: '/workshops', label: t('navWorkshops'), icon: Presentation },
    { to: '/participants', label: t('navParticipants'), icon: Users },
    ...(isAdmin
      ? [
          { to: '/organizations', label: t('navOrganizations'), icon: Building2 },
          { to: '/audit', label: t('navAuditExports'), icon: History },
        ]
      : []),
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-e border-[#F0D6D5]">
      {/* Brand Header */}
      <div className="p-5 border-b border-[#F5E1E0]">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3"
        >
          <div className="w-11 h-11 rounded-2xl bg-brand text-white flex items-center justify-center shadow-sm shrink-0 overflow-hidden">
            {activeOrg?.logo_url ? (
              <img
                src={activeOrg.logo_url}
                alt="logo"
                className="w-full h-full object-contain bg-white p-1"
              />
            ) : (
              <FileCheck2 className="w-6 h-6 text-[#F9E0DF]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-base text-brand leading-tight truncate">
              {t('appName')}
            </div>
            <div className="text-xs text-[#7D5A5F] truncate mt-0.5">
              {lang === 'ar'
                ? activeOrg?.name_ar || t('heartInitiative')
                : activeOrg?.name_en || activeOrg?.name_ar || t('heartInitiative')}
            </div>
          </div>
        </Link>

        {/* Organization Switcher */}
        {organizations.length > 0 && (
          <div className="mt-4">
            <select
              value={activeOrg?.id || ''}
              onChange={(e) => setActiveOrgId(Number(e.target.value))}
              className="w-full rounded-xl bg-[#FDF6F6] border border-[#ECCACA] px-3 py-2 text-xs font-bold text-[#4B2328] focus:outline-none focus:ring-2 focus:ring-[#722731]/25"
              aria-label="Organization"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {lang === 'ar' ? org.name_ar : org.name_en || org.name_ar} ({org.code_prefix})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-all ${
                  isActive
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-[#5A353A] hover:bg-[#F9E0DF]/65 hover:text-brand'
                }`
              }
            >
              <Icon className="w-4.5 h-4.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}

        <div className="pt-3 mt-3 border-t border-[#F5E1E0]">
          <Link
            to="/verify"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold text-brand bg-[#F9E0DF]/60 hover:bg-[#F9E0DF] transition-colors"
          >
            <ShieldCheck className="w-4.5 h-4.5 shrink-0" />
            <span className="truncate">{t('navPublicVerify')}</span>
          </Link>
        </div>
      </nav>

      {/* User Footer */}
      <div className="p-4 border-t border-[#F5E1E0] bg-[#FDF9F9]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[#2B171A] truncate">{user?.name}</span>
              <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[#F9E0DF] text-brand text-[10px] font-extrabold">
                {roleLabel}
              </span>
            </div>
            <div className="text-[11px] text-[#8A676C] truncate">{user?.email}</div>
          </div>
          <button
            onClick={handleLogout}
            title={t('signOut')}
            className="p-2 rounded-lg text-[#7D5A5F] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FDF8F8]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 end-4 z-20 p-1.5 rounded-lg bg-[#F9E0DF] text-brand"
            >
              <X className="w-5 h-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-[#F0D6D5] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#F9E0DF]/70 text-brand hover:bg-[#F9E0DF]"
              aria-label="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-brand bg-[#F9E0DF]/70 px-3 py-1.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-brand" />
              <span className="truncate max-w-[260px]">
                {lang === 'ar'
                  ? activeOrg?.name_ar || t('heartInitiative')
                  : activeOrg?.name_en || activeOrg?.name_ar}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to="/verify"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#5A353A] hover:bg-[#F9E0DF]/60 transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-brand" />
              <span>{t('navPublicVerify')}</span>
            </Link>

            <button
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#ECCACA] bg-white hover:bg-[#F9E0DF]/50 text-xs font-bold text-brand transition-colors cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
