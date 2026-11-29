import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Language, Organization, User } from '../../shared/types';
import { translations, type TranslationKey } from '../i18n/translations';
import { apiFetch } from '../lib/api';

interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
  user: User | null;
  authLoading: boolean;
  setUser: (user: User | null) => void;
  logout: () => Promise<void>;
  organizations: Organization[];
  activeOrg: Organization | null;
  setActiveOrgId: (id: number) => void;
  refreshOrganizations: () => Promise<void>;
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function darkenHex(hex: string, amount = 0.2): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#571C24';
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('ch_lang');
    return saved === 'en' ? 'en' : 'ar';
  });

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<number | null>(() => {
    const saved = localStorage.getItem('ch_active_org');
    return saved ? Number(saved) : null;
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    localStorage.setItem('ch_lang', next);
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'en' : 'ar');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const refreshOrganizations = useCallback(async () => {
    try {
      const data = await apiFetch<{ organizations: Organization[] }>('/api/organizations');
      setOrganizations(data.organizations);
      if (data.organizations.length > 0) {
        setActiveOrgIdState((current) => {
          if (current && data.organizations.some((o) => o.id === current)) return current;
          const def = data.organizations.find((o) => o.is_default === 1) || data.organizations[0];
          localStorage.setItem('ch_active_org', String(def.id));
          return def.id;
        });
      }
    } catch {
      // ignore if not signed in
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    apiFetch<{ user: User }>('/api/auth/me')
      .then((data) => {
        if (mounted) setUser(data.user);
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      refreshOrganizations();
    } else {
      setOrganizations([]);
    }
  }, [user, refreshOrganizations]);

  const activeOrg =
    organizations.find((o) => o.id === activeOrgId) || organizations[0] || null;

  // Dynamically apply organization brand identity variables
  useEffect(() => {
    const root = document.documentElement;
    const primary = activeOrg?.primary_color || '#722731';
    const secondary = activeOrg?.secondary_color || '#F9E0DF';
    const accent = activeOrg?.accent_color || '#C89B3C';
    root.style.setProperty('--brand-primary', primary);
    root.style.setProperty('--brand-primary-dark', darkenHex(primary, 0.22));
    root.style.setProperty('--brand-secondary', secondary);
    root.style.setProperty('--brand-accent', accent);
  }, [activeOrg]);

  const setActiveOrgId = useCallback((id: number) => {
    setActiveOrgIdState(id);
    localStorage.setItem('ch_active_org', String(id));
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => translations[lang][key] ?? key,
    [lang]
  );

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        toggleLang,
        t,
        user,
        authLoading,
        setUser,
        logout,
        organizations,
        activeOrg,
        setActiveOrgId,
        refreshOrganizations,
        notify,
      }}
    >
      {children}

      {/* Global Toast Container */}
      <div className="fixed bottom-5 end-5 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto rounded-xl px-4 py-3 shadow-lg border text-sm font-semibold flex items-center gap-2.5 transition-all ${
              item.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : item.type === 'info'
                ? 'bg-white border-brand-soft text-[#2B171A]'
                : 'bg-[#722731] border-[#571C24] text-white'
            }`}
          >
            <span className="inline-block w-2 h-2 rounded-full shrink-0 bg-current opacity-80" />
            <span className="leading-snug">{item.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
