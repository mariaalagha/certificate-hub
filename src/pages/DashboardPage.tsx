import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Ban,
  Clock,
  Download,
  ExternalLink,
  Palette,
  PlusCircle,
  Presentation,
  Upload,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, downloadBlob } from '../lib/api';
import type { DashboardStats } from '../../shared/types';

export const DashboardPage: React.FC = () => {
  const { lang, t, activeOrg, notify } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const q = activeOrg ? `?organizationId=${activeOrg.id}` : '';
    apiFetch<DashboardStats>(`/api/dashboard${q}`)
      .then((data) => {
        if (active) setStats(data);
      })
      .catch((err) => {
        if (active) {
          notify(
            err instanceof ApiError ? err.getLocalized(lang) : 'Failed to load dashboard',
            'error'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeOrg, lang, notify]);

  const handleQuickPdf = async (certId: number, code: string) => {
    setDownloadingId(certId);
    try {
      await downloadBlob(`/api/certificates/${certId}/pdf`, `${code}.pdf`);
      notify(lang === 'ar' ? `تم تنزيل الشهادة ${code}` : `Downloaded ${code}.pdf`);
    } catch (err) {
      notify(
        err instanceof ApiError ? err.getLocalized(lang) : 'PDF download failed',
        'error'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-24 text-brand font-bold">
        {t('loading')}
      </div>
    );
  }

  const statCards = [
    {
      label: t('activeCertificates'),
      value: stats?.activeCertificates ?? 0,
      sub: `${stats?.issuedThisMonth ?? 0} ${t('issuedThisMonth')}`,
      icon: Award,
      accent: 'bg-brand text-white',
    },
    {
      label: t('totalParticipants'),
      value: stats?.totalParticipants ?? 0,
      sub: `${stats?.totalCertificates ?? 0} ${t('totalCertificates')}`,
      icon: Users,
      accent: 'bg-[#F9E0DF] text-brand',
    },
    {
      label: t('totalWorkshops'),
      value: stats?.totalWorkshops ?? 0,
      sub: `${stats?.totalTrainingHours ?? 0} ${t('hoursUnit')}`,
      icon: Presentation,
      accent: 'bg-[#F9E0DF] text-brand',
    },
    {
      label: t('revokedCertificates'),
      value: stats?.revokedCertificates ?? 0,
      sub: `${stats?.totalTemplates ?? 0} ${t('navTemplates')}`,
      icon: Ban,
      accent: 'bg-red-50 text-red-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-[#2B171A]">{t('navDashboard')}</h1>
          <p className="text-sm text-[#7D5A5F] mt-1">
            {lang === 'ar'
              ? `نظرة شاملة على أداء الشهادات والورش في ${activeOrg?.name_ar || 'مبادرة قلب المجتمع'}`
              : `Overview of certificates, workshops, and participants for ${activeOrg?.name_en || activeOrg?.name_ar || 'Heart of the Community'}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/certificates?issue=1"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold shadow-sm transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{t('quickIssue')}</span>
          </Link>
          <Link
            to="/participants?import=1"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F9E0DF] hover:bg-[#F3D0CE] text-brand text-sm font-bold transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>{t('importParticipants')}</span>
          </Link>
          <Link
            to="/templates"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#ECCACA] hover:bg-[#FDF6F6] text-[#4B2328] text-sm font-bold transition-colors"
          >
            <Palette className="w-4 h-4 text-brand" />
            <span>{t('designTemplate')}</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-2xl p-5 border border-[#F0D6D5] shadow-xs flex items-start justify-between gap-3"
            >
              <div>
                <p className="text-xs font-bold text-[#7D5A5F]">{card.label}</p>
                <p className="text-3xl font-extrabold text-[#2B171A] mt-2">{card.value}</p>
                <p className="text-xs text-[#9A7177] mt-1.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{card.sub}</span>
                </p>
              </div>
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${card.accent}`}>
                <Icon className="w-6 h-6" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-extrabold text-[#2B171A]">{t('monthlyIssuance')}</h2>
            <span className="text-xs font-bold text-brand bg-[#F9E0DF]/70 px-3 py-1 rounded-full">
              {stats?.totalTrainingHours ?? 0} {t('hoursUnit')}
            </span>
          </div>
          {stats?.monthlyTrend && stats.monthlyTrend.length > 0 ? (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F4E2E1" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#7D5A5F' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7D5A5F' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #F0D6D5',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name={t('active')}
                    fill={activeOrg?.primary_color || '#722731'}
                    radius={[8, 8, 0, 0]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="revoked"
                    name={t('revoked')}
                    fill="#E57373"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-[#9A7177]">
              {t('noData')}
            </div>
          )}
        </div>

        {/* Top Workshops */}
        <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-extrabold text-[#2B171A]">{t('topWorkshops')}</h2>
            <Link to="/workshops" className="text-xs font-bold text-brand hover:underline">
              {t('viewAll')}
            </Link>
          </div>
          <div className="space-y-3 flex-1">
            {stats?.topWorkshops && stats.topWorkshops.length > 0 ? (
              stats.topWorkshops.map((w) => {
                const max = Math.max(...stats.topWorkshops.map((x) => x.count), 1);
                const pct = Math.round((w.count / max) * 100);
                return (
                  <div key={w.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#2B171A] truncate">
                        {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
                      </span>
                      <span className="font-extrabold text-brand shrink-0">
                        {w.count} {t('certificatesUnit')}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F9E0DF]/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand transition-all"
                        style={{ width: `${Math.max(pct, 6)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-sm text-[#9A7177]">{t('noData')}</div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Certificates & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-extrabold text-[#2B171A]">{t('recentCertificates')}</h2>
            <Link to="/certificates" className="text-xs font-bold text-brand hover:underline">
              {t('viewAll')}
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#F5E1E0] text-xs text-[#7D5A5F]">
                  <th className="py-2.5 text-start font-bold">{t('certificateCode')}</th>
                  <th className="py-2.5 text-start font-bold">{t('participant')}</th>
                  <th className="py-2.5 text-start font-bold">{t('workshop')}</th>
                  <th className="py-2.5 text-start font-bold">{t('status')}</th>
                  <th className="py-2.5 text-end font-bold">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FAF0F0]">
                {!stats?.recentCertificates || stats.recentCertificates.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-[#9A7177]">
                      {t('noData')}
                    </td>
                  </tr>
                ) : (
                  stats.recentCertificates.map((cert) => (
                  <tr key={cert.id} className="hover:bg-[#FDF8F8]">
                    <td className="py-3 font-mono text-xs font-bold text-brand" dir="ltr">
                      {cert.certificate_code}
                    </td>
                    <td className="py-3 font-bold text-[#2B171A]">
                      {lang === 'ar'
                        ? cert.participant_name_ar
                        : cert.participant_name_en || cert.participant_name_ar}
                    </td>
                    <td className="py-3 text-[#6B454B] max-w-[200px] truncate">
                      {lang === 'ar'
                        ? cert.workshop_title_ar
                        : cert.workshop_title_en || cert.workshop_title_ar}
                    </td>
                    <td className="py-3">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          cert.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {cert.status === 'active' ? t('active') : t('revoked')}
                      </span>
                    </td>
                    <td className="py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleQuickPdf(cert.id, cert.certificate_code)}
                          disabled={downloadingId === cert.id}
                          title={t('downloadPdf')}
                          className="p-1.5 rounded-lg text-brand hover:bg-[#F9E0DF] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <Link
                          to={`/verify/${cert.certificate_code}`}
                          title={t('navPublicVerify')}
                          className="p-1.5 rounded-lg text-[#6B454B] hover:bg-[#F9E0DF] transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Activity Log */}
        <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-extrabold text-[#2B171A]">{t('recentActivity')}</h2>
            <Link to="/audit" className="text-xs font-bold text-brand hover:underline">
              {t('viewAll')}
            </Link>
          </div>
          <div className="space-y-3.5">
            {!stats?.recentLogs || stats.recentLogs.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#9A7177]">{t('noData')}</div>
            ) : (
              stats.recentLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 text-xs">
                  <span className="w-2 h-2 rounded-full bg-brand mt-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#2B171A] leading-relaxed">
                      {lang === 'ar' ? log.summary_ar : log.summary_en}
                    </p>
                    <p className="text-[11px] text-[#9A7177] mt-0.5">
                      {log.actor_name} • {log.created_at.slice(0, 16)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
