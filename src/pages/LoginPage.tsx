import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, Globe, Lock, Mail, ShieldCheck, Sparkles, User as UserIcon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch } from '../lib/api';
import type { User } from '../../shared/types';

export const LoginPage: React.FC = () => {
  const { lang, toggleLang, t, setUser, notify } = useApp();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    apiFetch<{ needsSetup: boolean }>('/api/auth/setup-status')
      .then((res) => {
        if (mounted) setNeedsSetup(Boolean(res.needsSetup));
      })
      .catch(() => {
        if (mounted) setNeedsSetup(false);
      })
      .finally(() => {
        if (mounted) setCheckingSetup(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = needsSetup ? { name, email, password } : { email, password };

      const data = await apiFetch<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      notify(
        needsSetup
          ? lang === 'ar'
            ? `تم إنشاء حساب المدير العام بنجاح — أهلاً بك ${data.user.name}`
            : `Admin account created — Welcome, ${data.user.name}`
          : lang === 'ar'
          ? `أهلاً بك ${data.user.name}`
          : `Welcome back, ${data.user.name}`
      );
      navigate('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.getLocalized(lang));
      } else {
        setError(lang === 'ar' ? 'تعذر تسجيل الدخول' : 'Authentication failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FDF8F8]">
      {/* Brand Showcase Panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-[#722731] via-[#5E1E27] to-[#43131A] text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -end-24 w-80 h-80 rounded-full bg-[#F9E0DF]/10 blur-2xl" />
        <div className="absolute -bottom-28 -start-20 w-96 h-96 rounded-full bg-[#C89B3C]/10 blur-3xl" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#F9E0DF] text-[#722731] flex items-center justify-center shadow-lg">
              <Award className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">{t('appName')}</h1>
              <p className="text-xs text-[#F9E0DF]/85">{t('heartInitiative')}</p>
            </div>
          </div>

          <button
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white border border-white/15 cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
          </button>
        </div>

        <div className="relative z-10 my-10 lg:my-0 space-y-6 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F9E0DF]/15 border border-[#F9E0DF]/25 text-[#F9E0DF] text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar'
                ? 'هوية مبادرة قلب المجتمع — Heart of the Community'
                : 'Heart of the Community — Official Certificate Platform'}
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold leading-snug">
            {lang === 'ar'
              ? 'إدارة وإصدار الشهادات التدريبية باحترافية وأمان'
              : 'Issue, Design & Verify Training Certificates Effortlessly'}
          </h2>

          <p className="text-sm sm:text-base text-[#F9E0DF]/85 leading-relaxed">
            {lang === 'ar'
              ? 'نظام الشهادات المؤسسي الموحد لإصدار شهادات المدربين والمشاركين والمساهمين مع رمز QR فريد وبوابة تحقق عامة فورية.'
              : 'Unified institutional certificate system for trainers, participants, and contributors with unique QR codes and instant public verification.'}
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { ar: 'دعم عربي PDF', en: 'Arabic PDF' },
              { ar: 'تحقق QR فوري', en: 'Instant QR Verify' },
              { ar: 'منع التكرار', en: 'Anti-Duplicate' },
            ].map((badge) => (
              <div
                key={badge.en}
                className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-center text-xs font-bold text-[#F9E0DF]"
              >
                {lang === 'ar' ? badge.ar : badge.en}
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-[#F9E0DF]/75 pt-4 border-t border-white/15">
          <span>© {new Date().getFullYear()} Certificate Hub</span>
          <Link
            to="/verify"
            className="inline-flex items-center gap-1.5 font-bold text-[#F9E0DF] hover:underline"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t('verifyPublicCta')}</span>
          </Link>
        </div>
      </div>

      {/* Login / First-Time Admin Setup Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-[#F0D6D5] p-7 sm:p-9">
          <div className="mb-7">
            <h2 className="text-2xl font-extrabold text-[#2B171A]">
              {needsSetup
                ? lang === 'ar'
                  ? 'إعداد حساب المدير الأول'
                  : 'First-Time Admin Setup'
                : t('welcomeBack')}
            </h2>
            <p className="text-sm text-[#7D5A5F] mt-1.5">
              {needsSetup
                ? lang === 'ar'
                  ? 'أنشئ حساب المدير العام الأول لتأمين لوحة تحكم مبادرة قلب المجتمع'
                  : 'Create the initial super admin account to secure your Certificate Hub workspace'
                : t('loginSubtitle')}
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-red-800">
              {error}
            </div>
          )}

          {checkingSetup ? (
            <div className="py-10 text-center text-sm font-bold text-[#722731]">{t('loading')}</div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {needsSetup && (
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                    {lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3.5" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={lang === 'ar' ? 'أدخل اسم المدير' : 'Enter admin name'}
                      className="w-full rounded-xl border border-[#E7CBCB] bg-[#FDF9F9] ps-10 pe-4 py-3 text-sm focus:bg-white focus:border-[#722731] focus:outline-none focus:ring-2 focus:ring-[#722731]/20"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                  {t('email')}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3.5" />
                  <input
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@organization.org"
                    className="w-full rounded-xl border border-[#E7CBCB] bg-[#FDF9F9] ps-10 pe-4 py-3 text-sm focus:bg-white focus:border-[#722731] focus:outline-none focus:ring-2 focus:ring-[#722731]/20"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                  {t('password')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3.5" />
                  <input
                    type="password"
                    required
                    minLength={needsSetup ? 10 : 4}
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full rounded-xl border border-[#E7CBCB] bg-[#FDF9F9] ps-10 pe-4 py-3 text-sm focus:bg-white focus:border-[#722731] focus:outline-none focus:ring-2 focus:ring-[#722731]/20"
                    dir="ltr"
                  />
                </div>
                {needsSetup && (
                  <p className="text-[11px] text-[#7D5A5F] mt-1.5">
                    {lang === 'ar'
                      ? 'يجب أن تكون كلمة المرور 10 أحرف على الأقل وتتضمن حرفاً كبيراً وصغيراً ورقماً.'
                      : 'Password must be at least 10 characters with uppercase, lowercase, and a number.'}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#722731] hover:bg-[#571C24] disabled:opacity-60 text-white font-bold py-3 text-sm shadow-md transition-colors cursor-pointer"
              >
                {loading
                  ? t('loading')
                  : needsSetup
                  ? lang === 'ar'
                    ? 'إنشاء حساب المدير والدخول'
                    : 'Create Admin Account'
                  : t('signIn')}
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-[#F5E1E0] text-center">
            <Link
              to="/verify"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#722731] hover:underline"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t('verifyPublicCta')}</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
