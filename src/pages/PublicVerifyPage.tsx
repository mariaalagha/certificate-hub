import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertOctagon,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Globe,
  Search,
  ShieldCheck,
  Tag,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadBlob } from '../lib/api';
import { CertificatePreview } from '../components/CertificatePreview';
import type {
  CertificateRenderData,
  CertificateType,
  CertificateTypeConfig,
  MasterTemplate,
} from '../../shared/types';

interface VerifyResponse {
  found: boolean;
  status: 'active' | 'revoked' | 'not_found';
  code?: string;
  certificate?: {
    certificate_code: string;
    cert_type: CertificateType;
    cert_type_label_ar: string;
    cert_type_label_en: string;
    role_title: string;
    status: 'active' | 'revoked';
    issued_at: string;
    revoked_at: string | null;
    revocation_reason: string | null;
    participant_name_ar: string;
    participant_name_en: string;
    workshop_title_ar: string;
    workshop_title_en: string;
    trainer_name_ar: string;
    trainer_name_en: string;
    workshop_date: string;
    workshop_hours: number;
    contribution_hours: number;
    org_name_ar: string;
    org_name_en: string;
    org_logo_url: string;
    org_primary_color: string;
    org_secondary_color: string;
  };
  master?: MasterTemplate;
  typeConfig?: CertificateTypeConfig;
  renderData?: CertificateRenderData;
}

export const PublicVerifyPage: React.FC = () => {
  const { code: paramCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { lang, toggleLang, t, user, notify } = useApp();

  const [inputCode, setInputCode] = useState(paramCode || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);

  useEffect(() => {
    if (!paramCode) {
      setResult(null);
      return;
    }
    setInputCode(paramCode);
    setLoading(true);
    apiFetch<VerifyResponse>(`/api/public/verify/${encodeURIComponent(paramCode)}`)
      .then((res) => setResult(res))
      .catch(() => setResult({ found: false, status: 'not_found', code: paramCode }))
      .finally(() => setLoading(false));
  }, [paramCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputCode.trim();
    if (!cleaned) return;
    navigate(`/verify/${encodeURIComponent(cleaned)}`);
  };

  const handlePublicDownloadPdf = async () => {
    if (!result?.certificate) return;
    setPdfLoading(true);
    try {
      await downloadBlob(
        `/api/public/verify/${encodeURIComponent(result.certificate.certificate_code)}/pdf`,
        `${result.certificate.certificate_code}.pdf`
      );
    } catch {
      notify(lang === 'ar' ? 'تعذر تنزيل الشهادة' : 'Download failed', 'error');
    } finally {
      setPdfLoading(false);
    }
  };

  const cert = result?.certificate;

  return (
    <div className="min-h-screen bg-[#FDF8F8] flex flex-col">
      {/* Top Public Header */}
      <header className="bg-white border-b border-[#F0D6D5] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/verify" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#722731] text-[#F9E0DF] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-sm sm:text-base text-[#722731] leading-tight">
                {t('appName')}
              </div>
              <div className="text-[11px] text-[#7D5A5F]">{t('heartInitiative')}</div>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              to={user ? '/' : '/login'}
              className="px-3 py-1.5 rounded-xl bg-[#F9E0DF]/70 hover:bg-[#F9E0DF] text-xs font-bold text-[#722731]"
            >
              {user ? t('backToDashboard') : t('signIn')}
            </Link>
            <button
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#ECCACA] bg-white text-xs font-bold text-[#722731] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Search Section */}
      <div className="bg-gradient-to-b from-[#722731] to-[#561B23] text-white py-12 px-4">
        <div className="max-w-2xl mx-auto text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-[#F9E0DF] text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>{lang === 'ar' ? 'التحقق الرسمي الفوري — مبادرة قلب المجتمع' : 'Official Instant Verification'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{t('verifyPortalTitle')}</h1>
          <p className="text-sm text-[#F9E0DF]/85 max-w-xl mx-auto">
            {t('verifyPortalSubtitle')}
          </p>

          <form
            onSubmit={handleSubmit}
            className="mt-6 flex flex-col sm:flex-row gap-2.5 max-w-xl mx-auto"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-4" />
              <input
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder="HOC-2026-XXXXXX"
                dir="ltr"
                className="w-full rounded-xl bg-white text-[#2B171A] ps-11 pe-4 py-3.5 text-sm font-mono font-bold shadow-lg focus:outline-none focus:ring-2 focus:ring-[#F9E0DF]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3.5 rounded-xl bg-[#F9E0DF] hover:bg-white text-[#722731] font-extrabold text-sm shadow-lg transition-colors cursor-pointer shrink-0"
            >
              {loading ? t('loading') : t('verifyButton')}
            </button>
          </form>
        </div>
      </div>

      {/* Verification Result Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8">
        {loading && (
          <div className="bg-white rounded-3xl p-12 text-center border border-[#F0D6D5] text-brand font-bold">
            {t('loading')}
          </div>
        )}

        {!loading && result && result.status === 'not_found' && (
          <div className="bg-white rounded-3xl p-8 sm:p-10 border-2 border-red-200 shadow-sm text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <XCircle className="w-9 h-9" />
            </div>
            <h2 className="text-xl font-extrabold text-red-800">{t('verifiedNotFoundTitle')}</h2>
            <p className="text-sm text-[#6B454B] max-w-md mx-auto">{t('verifiedNotFoundDesc')}</p>
            {result.code && (
              <div className="inline-block font-mono text-xs bg-red-50 text-red-700 px-3 py-1 rounded-full">
                {result.code}
              </div>
            )}
          </div>
        )}

        {!loading && result && cert && (
          <div className="space-y-6">
            {/* Status Banner Card */}
            <div
              className={`rounded-3xl p-6 sm:p-7 border-2 shadow-sm ${
                result.status === 'active'
                  ? 'bg-[#FDF6F6] border-[#722731]/30'
                  : 'bg-red-50/80 border-red-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
                      result.status === 'active'
                        ? 'bg-[#722731] text-[#F9E0DF]'
                        : 'bg-red-600 text-white'
                    }`}
                  >
                    {result.status === 'active' ? (
                      <CheckCircle2 className="w-8 h-8" />
                    ) : (
                      <AlertOctagon className="w-8 h-8" />
                    )}
                  </div>
                  <div>
                    <h2
                      className={`text-xl font-extrabold ${
                        result.status === 'active' ? 'text-[#722731]' : 'text-red-900'
                      }`}
                    >
                      {result.status === 'active'
                        ? t('verifiedValidTitle')
                        : t('verifiedRevokedTitle')}
                    </h2>
                    <p
                      className={`text-sm mt-1 ${
                        result.status === 'active' ? 'text-[#5A353A]' : 'text-red-800'
                      }`}
                    >
                      {result.status === 'active'
                        ? t('verifiedValidDesc')
                        : t('verifiedRevokedDesc')}
                    </p>
                  </div>
                </div>

                {result.status === 'active' && (
                  <button
                    onClick={handlePublicDownloadPdf}
                    disabled={pdfLoading}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#722731] hover:bg-[#571C24] text-white text-sm font-bold shadow cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>{pdfLoading ? t('loading') : t('downloadPdf')}</span>
                  </button>
                )}
              </div>

              {result.status === 'revoked' && (
                <div className="mt-5 rounded-2xl bg-white/90 border border-red-200 p-4 text-sm text-red-900 space-y-1">
                  <div>
                    <span className="font-extrabold">{t('revokedDateLabel')}: </span>
                    <span>{cert.revoked_at?.slice(0, 16)}</span>
                  </div>
                  <div>
                    <span className="font-extrabold">{t('revokedReasonLabel')}: </span>
                    <span>{cert.revocation_reason}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Verified Details Grid */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#F0D6D5] shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#8A676C]">
                    {lang === 'ar' ? 'اسم المستفيد' : 'Recipient'}
                  </div>
                  <div className="text-lg font-extrabold text-[#2B171A]">
                    {cert.participant_name_ar}
                  </div>
                  {cert.participant_name_en && (
                    <div className="text-xs text-[#6B454B]" dir="ltr">
                      {cert.participant_name_en}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#8A676C]">{t('certificateCode')}</div>
                  <div className="font-mono text-base font-extrabold text-[#722731]" dir="ltr">
                    {cert.certificate_code}
                  </div>
                  <div className="text-xs text-[#6B454B]">
                    {lang === 'ar' ? cert.org_name_ar : cert.org_name_en || cert.org_name_ar}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#8A676C]">
                    {lang === 'ar' ? 'نوع الشهادة' : 'Certificate Type'}
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F9E0DF] text-[#722731] text-xs font-extrabold">
                    <Tag className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar' ? cert.cert_type_label_ar : cert.cert_type_label_en}
                    </span>
                  </div>
                  {cert.cert_type === 'contributor' && cert.role_title && (
                    <div className="text-xs font-bold text-[#5A353A] mt-1">
                      {lang === 'ar' ? 'الدور:' : 'Role:'} {cert.role_title}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#8A676C]">
                    {lang === 'ar' ? 'الورشة أو النشاط' : 'Workshop / Activity'}
                  </div>
                  <div className="text-base font-extrabold text-[#2B171A]">
                    {lang === 'ar'
                      ? cert.workshop_title_ar
                      : cert.workshop_title_en || cert.workshop_title_ar}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 sm:col-span-2 pt-3 border-t border-[#FAF0F0]">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F9E0DF]/70 text-[#722731] text-xs font-bold">
                    <Calendar className="w-3.5 h-3.5" />
                    {cert.workshop_date}
                  </span>
                  {cert.cert_type !== 'contributor' && cert.workshop_hours > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F9E0DF]/70 text-[#722731] text-xs font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      {cert.workshop_hours} {lang === 'ar' ? 'ساعات تدريبية' : 'Training Hours'}
                    </span>
                  )}
                  {cert.cert_type === 'contributor' && cert.contribution_hours > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F9E0DF]/70 text-[#722731] text-xs font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      {cert.contribution_hours} {lang === 'ar' ? 'ساعات مساهمة' : 'Contribution Hours'}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FDF6F6] border border-[#ECCACA] text-[#5A353A] text-xs font-bold">
                    <Award className="w-3.5 h-3.5" />
                    {t('issuedAt')}: {cert.issued_at.slice(0, 10)}
                  </span>
                </div>
              </div>
            </div>

            {/* Official Unified Certificate Preview */}
            {result.master && result.typeConfig && result.renderData && (
              <div className="bg-white rounded-3xl p-4 sm:p-6 border border-[#F0D6D5] shadow-xs">
                <CertificatePreview
                  master={result.master}
                  typeConfig={result.typeConfig}
                  data={result.renderData}
                />
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="py-5 text-center text-xs text-[#8A676C] border-t border-[#F0D6D5] bg-white">
        Certificate Hub — {lang === 'ar' ? 'نظام التحقق الموحد لمبادرة قلب المجتمع' : 'Heart of the Community Verification Portal'}
      </footer>
    </div>
  );
};
