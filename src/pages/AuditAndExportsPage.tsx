import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  Search,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, downloadBlob } from '../lib/api';
import type { AuditLog, User } from '../../shared/types';

export const AuditAndExportsPage: React.FC = () => {
  const { lang, t, activeOrg, user, notify } = useApp();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });
  const [newUserForm, setNewUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'admin' as 'admin' | 'issuer' | 'super_admin',
  });

  const isSuperAdmin = user?.role === 'super_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeOrg) params.set('organizationId', String(activeOrg.id));
      if (actionFilter) params.set('action', actionFilter);
      if (search.trim()) params.set('search', search.trim());

      const logRes = await apiFetch<{ logs: AuditLog[] }>(`/api/audit-logs?${params.toString()}`);
      setLogs(logRes.logs);

      if (isSuperAdmin) {
        const userRes = await apiFetch<{ users: User[] }>('/api/auth/users');
        setUsers(userRes.users);
      } else {
        setUsers([]);
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, actionFilter, search, lang, notify, isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleExport = async (type: string, format: 'xlsx' | 'csv') => {
    try {
      const orgQ = activeOrg ? `&organizationId=${activeOrg.id}` : '';
      await downloadBlob(
        `/api/exports/${type}?format=${format}${orgQ}`,
        `CertificateHub-${type}.${format}`
      );
      notify(lang === 'ar' ? 'تم تصدير البيانات بنجاح' : 'Data exported successfully');
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Export failed', 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwdForm),
      });
      notify(lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح' : 'Password updated');
      setPwdForm({ currentPassword: '', newPassword: '' });
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Password update failed', 'error');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify(newUserForm),
      });
      notify(lang === 'ar' ? 'تمت إضافة المستخدم بنجاح' : 'User created');
      setNewUserForm({ name: '', email: '', password: '', role: 'admin' });
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'User creation failed', 'error');
    }
  };

  const handleDeleteUser = async (id: number) => {
    if (!window.confirm(t('confirmDelete'))) return;
    try {
      await apiFetch(`/api/auth/users/${id}`, { method: 'DELETE' });
      notify(lang === 'ar' ? 'تم حذف المستخدم' : 'User deleted');
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Delete failed', 'error');
    }
  };

  const exportItems = [
    {
      type: 'certificates',
      titleAr: 'سجل جميع الشهادات',
      titleEn: 'All Certificates Registry',
    },
    {
      type: 'revoked',
      titleAr: 'سجل الشهادات الملغاة',
      titleEn: 'Revoked Certificates Log',
    },
    {
      type: 'participants',
      titleAr: 'قائمة المشاركين',
      titleEn: 'Participants Directory',
    },
    {
      type: 'workshops',
      titleAr: 'الورش التدريبية والمدربون',
      titleEn: 'Workshops & Trainers',
    },
    {
      type: 'audit_logs',
      titleAr: 'سجل العمليات الكامل',
      titleEn: 'Complete Audit Trail',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Data Export Center */}
      <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-[#2B171A]">{t('exportsCenterTitle')}</h1>
            <p className="text-sm text-[#7D5A5F] mt-1">
              {lang === 'ar'
                ? 'صدّر تقاريرك بصيغة Excel (.xlsx) أو CSV متوافق مع العربية بضغطة زر'
                : 'Export clean reports in Excel (.xlsx) or UTF-8 Arabic-compatible CSV'}
            </p>
          </div>
          {isSuperAdmin && (
            <button
              onClick={async () => {
                try {
                  await downloadBlob(
                    '/api/admin/backup-db',
                    `CertificateHub-Backup-${new Date().toISOString().slice(0, 10)}.db`
                  );
                  notify(
                    lang === 'ar'
                      ? 'تم تنزيل النسخة الاحتياطية الكاملة لقاعدة البيانات'
                      : 'Full database backup downloaded'
                  );
                  await loadData();
                } catch (err) {
                  notify(
                    err instanceof ApiError ? err.getLocalized(lang) : 'Backup failed',
                    'error'
                  );
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F9E0DF] hover:bg-[#F2CECC] text-brand text-xs sm:text-sm font-bold cursor-pointer shrink-0"
            >
              <Database className="w-4 h-4" />
              <span>
                {lang === 'ar' ? 'نسخة احتياطية كاملة (.db)' : 'Full DB Backup (.db)'}
              </span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {exportItems.map((item) => (
            <div
              key={item.type}
              className="rounded-2xl border border-[#F0D6D5] bg-[#FDF9F9] p-4 flex flex-col justify-between gap-3"
            >
              <div className="font-extrabold text-sm text-[#2B171A]">
                {lang === 'ar' ? item.titleAr : item.titleEn}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExport(item.type, 'xlsx')}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-brand text-white text-xs font-bold hover:opacity-95 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>XLSX</span>
                </button>
                <button
                  onClick={() => handleExport(item.type, 'csv')}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-white border border-[#ECCACA] text-brand text-xs font-bold hover:bg-[#F9E0DF]/60 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white rounded-2xl border border-[#F0D6D5] shadow-xs overflow-hidden">
        <div className="p-5 border-b border-[#F5E1E0] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-brand" />
            <h2 className="text-lg font-extrabold text-[#2B171A]">{t('auditLogTitle')}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('search')}
                className="rounded-xl border border-[#ECCACA] ps-9 pe-3 py-1.5 text-xs w-52"
              />
            </div>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-xl border border-[#ECCACA] px-3 py-1.5 text-xs font-bold text-[#4B2328]"
            >
              <option value="">{t('all')}</option>
              <option value="certificate">Certificates</option>
              <option value="participant">Participants</option>
              <option value="workshop">Workshops</option>
              <option value="template">Templates</option>
              <option value="organization">Organizations</option>
              <option value="data.export">Exports</option>
              <option value="auth">Auth</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-[#FDF6F6] sticky top-0">
              <tr className="border-b border-[#F0D6D5] text-xs text-[#6B454B]">
                <th className="py-3 px-4 text-start font-extrabold">{t('timestamp')}</th>
                <th className="py-3 px-4 text-start font-extrabold">{t('actor')}</th>
                <th className="py-3 px-4 text-start font-extrabold">{t('operation')}</th>
                <th className="py-3 px-4 text-start font-extrabold">{t('details')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF0F0]">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-brand font-bold">
                    {t('loading')}
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[#8A676C]">
                    {t('noData')}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FDF9F9]">
                    <td className="py-3 px-4 font-mono text-xs text-[#7D5A5F] whitespace-nowrap" dir="ltr">
                      {log.created_at.slice(0, 19)}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#2B171A] whitespace-nowrap">
                      {log.actor_name}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full font-mono text-[11px] font-bold ${
                          log.action.includes('revoke') || log.action.includes('delete')
                            ? 'bg-red-50 text-red-700'
                            : 'bg-[#F9E0DF]/80 text-brand'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#4B2328]">
                      {lang === 'ar' ? log.summary_ar : log.summary_en}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security & Admin Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-brand">
            <KeyRound className="w-5 h-5" />
            <h2 className="text-base font-extrabold text-[#2B171A]">{t('changePassword')}</h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#4B2328] mb-1">
                {t('currentPassword')}
              </label>
              <input
                type="password"
                required
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#4B2328] mb-1">
                {t('newPassword')}
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                dir="ltr"
              />
              <p className="text-[11px] text-[#7D5A5F] mt-1">
                {lang === 'ar'
                  ? '10 أحرف على الأقل تتضمن حرفاً كبيراً وصغيراً ورقماً (تُغلق الجلسات الأخرى تلقائياً)'
                  : 'Min 10 chars with upper, lower, and digit (invalidates other sessions)'}
              </p>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-brand bg-brand-hover text-white text-xs font-bold cursor-pointer"
            >
              {t('save')}
            </button>
          </form>
        </div>

        {isSuperAdmin && (
          <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs space-y-4">
            <div className="flex items-center gap-2 text-brand">
              <Shield className="w-5 h-5" />
              <h2 className="text-base font-extrabold text-[#2B171A]">{t('securitySettingsTitle')}</h2>
            </div>

            <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                required
                placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                value={newUserForm.name}
                onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                className="rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs"
              />
              <input
                type="email"
                required
                placeholder={t('email')}
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                className="rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs"
                dir="ltr"
              />
              <input
                type="password"
                required
                minLength={10}
                placeholder={lang === 'ar' ? 'كلمة مرور قوية (10+ أحرف)' : 'Strong Password (10+ chars)'}
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                className="rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs"
                dir="ltr"
              />
              <select
                value={newUserForm.role}
                onChange={(e) =>
                  setNewUserForm({
                    ...newUserForm,
                    role: e.target.value as 'super_admin' | 'admin' | 'issuer',
                  })
                }
                className="rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs font-bold text-[#4B2328]"
              >
                <option value="issuer">{lang === 'ar' ? 'مُصدر شهادات (Issuer)' : 'Issuer'}</option>
                <option value="admin">{lang === 'ar' ? 'مدير (Admin)' : 'Admin'}</option>
                <option value="super_admin">{lang === 'ar' ? 'مدير عام (Super Admin)' : 'Super Admin'}</option>
              </select>
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand bg-brand-hover text-white text-xs font-bold py-2 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t('addAdminUser')}</span>
              </button>
            </form>

            <div className="divide-y divide-[#FAF0F0] border-t border-[#F5E1E0] pt-2">
              {users.map((u) => (
                <div key={u.id} className="py-2 flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-[#2B171A]">{u.name}</span>
                    <span className="text-[#8A676C] mx-1.5" dir="ltr">
                      ({u.email})
                    </span>
                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#F9E0DF] text-brand text-[10px] font-bold">
                      {u.role}
                    </span>
                  </div>
                  {u.id !== user?.id && (
                    <button
                      onClick={() => handleDeleteUser(u.id)}
                      className="p-1 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
