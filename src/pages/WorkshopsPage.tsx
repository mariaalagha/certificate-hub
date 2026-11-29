import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  Calendar,
  Clock,
  Edit3,
  FileArchive,
  FileText,
  MapPin,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, downloadBlob } from '../lib/api';
import {
  CERTIFICATE_BODY_VARIABLES,
  type CertificateTemplate,
  type Workshop,
  type WorkshopMode,
} from '../../shared/types';

export const WorkshopsPage: React.FC = () => {
  const { lang, t, activeOrg, user, notify } = useApp();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const navigate = useNavigate();
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [zipLoadingId, setZipLoadingId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const customBodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [form, setForm] = useState({
    title_ar: '',
    title_en: '',
    trainer_name_ar: '',
    trainer_name_en: '',
    date: new Date().toISOString().slice(0, 10),
    end_date: '',
    hours: 4,
    mode: 'in_person' as WorkshopMode,
    location: '',
    description_ar: '',
    description_en: '',
    custom_body_female_ar: '',
    custom_body_male_ar: '',
    default_template_id: '' as string | number,
  });

  const insertWorkshopVariable = (token: string) => {
    const el = customBodyRef.current;
    const val = form.custom_body_female_ar;
    const start = el?.selectionStart ?? val.length;
    const end = el?.selectionEnd ?? val.length;
    const lead = start > 0 && !/\s$/.test(val.slice(0, start)) ? ' ' : '';
    const trail = end < val.length && !/^\s/.test(val.slice(end)) ? ' ' : '';
    const next = val.slice(0, start) + lead + token + trail + val.slice(end);
    setForm((prev) => ({ ...prev, custom_body_female_ar: next }));
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + lead.length + token.length + trail.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const loadData = useCallback(async () => {
    if (!activeOrg) return;
    setLoading(true);
    try {
      const [wRes, tRes] = await Promise.all([
        apiFetch<{ workshops: Workshop[] }>(
          `/api/workshops?organizationId=${activeOrg.id}&search=${encodeURIComponent(search)}`
        ),
        apiFetch<{ templates: CertificateTemplate[] }>(
          `/api/templates?organizationId=${activeOrg.id}`
        ),
      ]);
      setWorkshops(wRes.workshops);
      setTemplates(tRes.templates);
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, search, lang, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingId(null);
    const defTpl = templates.find((x) => x.is_default === 1) || templates[0];
    setForm({
      title_ar: '',
      title_en: '',
      trainer_name_ar: '',
      trainer_name_en: '',
      date: new Date().toISOString().slice(0, 10),
      end_date: '',
      hours: 4,
      mode: 'in_person',
      location: '',
      description_ar: '',
      description_en: '',
      custom_body_female_ar: '',
      custom_body_male_ar: '',
      default_template_id: defTpl?.id || '',
    });
    setModalOpen(true);
  };

  const openEdit = (w: Workshop) => {
    setEditingId(w.id);
    setForm({
      title_ar: w.title_ar,
      title_en: w.title_en,
      trainer_name_ar: w.trainer_name_ar,
      trainer_name_en: w.trainer_name_en,
      date: w.date,
      end_date: w.end_date,
      hours: w.hours,
      mode: w.mode,
      location: w.location,
      description_ar: w.description_ar,
      description_en: w.description_en,
      custom_body_female_ar: w.custom_body_female_ar || '',
      custom_body_male_ar: w.custom_body_male_ar || '',
      default_template_id: w.default_template_id || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    try {
      const payload = {
        ...form,
        organization_id: activeOrg.id,
        default_template_id: form.default_template_id ? Number(form.default_template_id) : null,
      };
      if (editingId) {
        await apiFetch(`/api/workshops/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify(lang === 'ar' ? 'تم تحديث بيانات الورشة' : 'Workshop updated');
      } else {
        await apiFetch('/api/workshops', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(lang === 'ar' ? 'تمت إضافة الورشة بنجاح' : 'Workshop created');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Save error', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t('confirmDelete'))) return;
    try {
      await apiFetch(`/api/workshops/${id}`, { method: 'DELETE' });
      notify(lang === 'ar' ? 'تم حذف الورشة' : 'Workshop deleted');
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Delete error', 'error');
    }
  };

  const handleDownloadWorkshopZip = async (w: Workshop) => {
    setZipLoadingId(w.id);
    try {
      await downloadBlob('/api/certificates/batch-zip', `workshop-${w.id}-certificates.zip`, {
        method: 'POST',
        body: JSON.stringify({ workshop_id: w.id }),
      });
      notify(lang === 'ar' ? 'تم تنزيل ملف ZIP لشهادات الورشة' : 'Workshop certificates ZIP downloaded');
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'ZIP failed', 'error');
    } finally {
      setZipLoadingId(null);
    }
  };

  const modeLabel = (mode: WorkshopMode) => {
    if (mode === 'online') return t('modeOnline');
    if (mode === 'hybrid') return t('modeHybrid');
    return t('modeInPerson');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#2B171A]">{t('navWorkshops')}</h1>
          <p className="text-sm text-[#7D5A5F] mt-1">
            {lang === 'ar'
              ? 'إدارة الورش التدريبية والمدربين وتواريخ الانعقاد وعدد الساعات'
              : 'Manage workshops, trainers, dates, training hours, and default templates'}
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('newWorkshop')}</span>
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3.5" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search')}
          className="w-full rounded-xl bg-white border border-[#ECCACA] ps-10 pe-4 py-2.5 text-sm focus:border-brand focus:outline-none"
        />
      </div>

      {/* Workshops Grid */}
      {loading ? (
        <div className="text-center py-16 text-brand font-bold">{t('loading')}</div>
      ) : workshops.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-[#F0D6D5] text-center text-[#8A676C]">
          {t('noData')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {workshops.map((w) => (
            <div
              key={w.id}
              className="bg-white rounded-2xl p-5 border border-[#F0D6D5] shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[#2B171A] leading-snug">
                      {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
                    </h3>
                    {w.title_en && lang === 'ar' && (
                      <p className="text-xs text-[#8A676C] mt-0.5" dir="ltr">
                        {w.title_en}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#F9E0DF] text-brand text-xs font-bold">
                    {modeLabel(w.mode)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#5A353A] font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-brand" />
                    {lang === 'ar' ? w.trainer_name_ar : w.trainer_name_en || w.trainer_name_ar}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand" />
                    {w.date}
                    {w.end_date && w.end_date !== w.date ? ` → ${w.end_date}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand" />
                    {w.hours} {t('hoursUnit')}
                  </span>
                  {w.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-brand" />
                      {w.location}
                    </span>
                  )}
                </div>

                {(w.description_ar || w.description_en) && (
                  <p className="text-xs text-[#7D5A5F] leading-relaxed line-clamp-2">
                    {lang === 'ar' ? w.description_ar : w.description_en || w.description_ar}
                  </p>
                )}

                {w.custom_body_female_ar && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FDF6F6] border border-[#ECCACA] text-[11px] font-bold text-brand">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[280px]">
                      {lang === 'ar' ? 'نص شهادة حضور مخصص لهذه الورشة' : 'Custom attendance certificate text'}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#F5E1E0] flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand bg-[#FDF6F6] border border-[#ECCACA] px-3 py-1.5 rounded-xl">
                  <Award className="w-3.5 h-3.5" />
                  <span>
                    {w.active_certificates_count ?? 0} {t('certificatesUnit')}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => navigate(`/certificates?issue=1&workshopId=${w.id}`)}
                    className="px-3 py-1.5 rounded-xl bg-brand bg-brand-hover text-white text-xs font-bold cursor-pointer"
                  >
                    {t('quickIssue')}
                  </button>
                  {(w.active_certificates_count ?? 0) > 0 && (
                    <button
                      onClick={() => handleDownloadWorkshopZip(w)}
                      disabled={zipLoadingId === w.id}
                      title={t('downloadZip')}
                      className="p-2 rounded-xl bg-[#F9E0DF]/80 text-brand hover:bg-[#F9E0DF] cursor-pointer disabled:opacity-50"
                    >
                      <FileArchive className="w-4 h-4" />
                    </button>
                  )}
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => openEdit(w)}
                        title={t('edit')}
                        className="p-2 rounded-xl bg-[#FDF6F6] border border-[#ECCACA] text-[#5A353A] hover:text-brand cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(w.id)}
                        title={t('delete')}
                        className="p-2 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#F0D6D5]">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#2B171A]">
                {editingId ? t('editWorkshop') : t('newWorkshop')}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('workshopTitleAr')} *
                  </label>
                  <input
                    required
                    value={form.title_ar}
                    onChange={(e) => setForm({ ...form, title_ar: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('workshopTitleEn')}
                  </label>
                  <input
                    value={form.title_en}
                    onChange={(e) => setForm({ ...form, title_en: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('trainerNameAr')} *
                  </label>
                  <input
                    required
                    value={form.trainer_name_ar}
                    onChange={(e) => setForm({ ...form, trainer_name_ar: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('trainerNameEn')}
                  </label>
                  <input
                    value={form.trainer_name_en}
                    onChange={(e) => setForm({ ...form, trainer_name_en: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('workshopDate')} *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('endDate')}
                  </label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('hoursCount')} *
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    required
                    value={form.hours}
                    onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('deliveryMode')}
                  </label>
                  <select
                    value={form.mode}
                    onChange={(e) => setForm({ ...form, mode: e.target.value as WorkshopMode })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  >
                    <option value="in_person">{t('modeInPerson')}</option>
                    <option value="online">{t('modeOnline')}</option>
                    <option value="hybrid">{t('modeHybrid')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('location')}
                  </label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('defaultTemplate')}
                  </label>
                  <select
                    value={form.default_template_id}
                    onChange={(e) => setForm({ ...form, default_template_id: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  >
                    <option value="">--</option>
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {lang === 'ar' ? tpl.name_ar : tpl.name_en || tpl.name_ar}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B2328] mb-1">
                  {t('descriptionAr')}
                </label>
                <textarea
                  dir="rtl"
                  rows={2}
                  value={form.description_ar}
                  onChange={(e) => setForm({ ...form, description_ar: e.target.value })}
                  className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm text-right"
                />
              </div>

              {/* Per-Workshop Custom Attendance Certificate Text */}
              <div className="rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-4 space-y-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-brand">
                    <FileText className="w-4 h-4" />
                    <span>
                      {lang === 'ar'
                        ? 'نص شهادة الحضور المخصص لهذه الورشة (أسفل اسم المشاركة — اختياري)'
                        : 'Custom Attendance Certificate Paragraph for This Workshop (Optional)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7D5A5F] mt-0.5">
                    {lang === 'ar'
                      ? 'اتركيه فارغاً لاستخدام النص العام من إعدادات القالب، أو اكتبي فقرة خاصة بهذه الورشة مع إدراج المتغيرات التلقائية.'
                      : 'Leave blank to use the global template text, or write a custom paragraph for this workshop.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CERTIFICATE_BODY_VARIABLES.filter((v) =>
                    (v.types as readonly string[]).includes('participant')
                  ).map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => insertWorkshopVariable(v.token)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#ECCACA] hover:bg-[#F9E0DF] text-[11px] font-bold text-brand cursor-pointer"
                      title={v.token}
                    >
                      + {lang === 'ar' ? v.labelAr : v.labelEn}
                    </button>
                  ))}
                </div>

                <textarea
                  ref={customBodyRef}
                  dir="rtl"
                  rows={3}
                  value={form.custom_body_female_ar}
                  onChange={(e) =>
                    setForm({ ...form, custom_body_female_ar: e.target.value })
                  }
                  placeholder={
                    lang === 'ar'
                      ? 'مثال: قد حضرت ورشة {{workshop_title}} المنعقدة بتاريخ {{workshop_date}} بواقع {{hours}}...'
                      : 'Leave empty to use default template text...'
                  }
                  className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3 py-2 text-sm leading-relaxed text-right focus:border-brand focus:outline-none"
                />

                <div>
                  <label className="block text-[11px] font-bold text-[#6B454B] mb-1">
                    {lang === 'ar'
                      ? 'صيغة المذكر (اختياري — إذا تُرك فارغاً سيُستخدم نفس النص أعلاه)'
                      : 'Masculine Wording (Optional — reuses primary text if empty)'}
                  </label>
                  <textarea
                    dir="rtl"
                    rows={2}
                    value={form.custom_body_male_ar}
                    onChange={(e) =>
                      setForm({ ...form, custom_body_male_ar: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3 py-2 text-xs leading-relaxed text-right focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#F5E1E0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#ECCACA] text-sm font-bold text-[#5A353A] cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold cursor-pointer"
                >
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
