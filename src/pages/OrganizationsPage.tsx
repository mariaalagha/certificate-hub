import React, { useState } from 'react';
import {
  Building2,
  Check,
  Edit3,
  Globe,
  Mail,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch } from '../lib/api';
import type { Organization } from '../../shared/types';

type OrgWithCounts = Organization & {
  workshops_count?: number;
  participants_count?: number;
  certificates_count?: number;
};

export const OrganizationsPage: React.FC = () => {
  const {
    lang,
    t,
    organizations,
    activeOrg,
    setActiveOrgId,
    refreshOrganizations,
    notify,
  } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name_ar: '',
    name_en: '',
    code_prefix: 'ORG',
    description_ar: '',
    description_en: '',
    primary_color: '#722731',
    secondary_color: '#F9E0DF',
    background_color: '#FFFFFF',
    accent_color: '#C89B3C',
    logo_url: '',
    signature_url: '',
    signer_name_ar: '',
    signer_name_en: '',
    signer_title_ar: '',
    signer_title_en: '',
    website: '',
    email: '',
  });

  const openCreate = () => {
    setEditingId(null);
    setForm({
      name_ar: '',
      name_en: '',
      code_prefix: 'ORG',
      description_ar: '',
      description_en: '',
      primary_color: '#722731',
      secondary_color: '#F9E0DF',
      background_color: '#FFFFFF',
      accent_color: '#C89B3C',
      logo_url: '',
      signature_url: '',
      signer_name_ar: '',
      signer_name_en: '',
      signer_title_ar: '',
      signer_title_en: '',
      website: '',
      email: '',
    });
    setModalOpen(true);
  };

  const openEdit = (org: Organization) => {
    setEditingId(org.id);
    setForm({
      name_ar: org.name_ar,
      name_en: org.name_en,
      code_prefix: org.code_prefix,
      description_ar: org.description_ar,
      description_en: org.description_en,
      primary_color: org.primary_color,
      secondary_color: org.secondary_color,
      background_color: org.background_color,
      accent_color: org.accent_color,
      logo_url: org.logo_url,
      signature_url: org.signature_url,
      signer_name_ar: org.signer_name_ar,
      signer_name_en: org.signer_name_en,
      signer_title_ar: org.signer_title_ar,
      signer_title_en: org.signer_title_en,
      website: org.website,
      email: org.email,
    });
    setModalOpen(true);
  };

  const handleUpload = async (file: File, field: 'logo_url' | 'signature_url') => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: fd,
      });
      setForm((prev) => ({ ...prev, [field]: res.url }));
      notify(lang === 'ar' ? 'تم رفع الصورة' : 'Image uploaded');
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Upload failed', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiFetch(`/api/organizations/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        notify(lang === 'ar' ? 'تم تحديث هوية المؤسسة' : 'Organization updated');
      } else {
        const res = await apiFetch<{ organization: Organization }>('/api/organizations', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        notify(
          lang === 'ar'
            ? 'تمت إضافة المؤسسة وإنشاء قالب افتراضي لها'
            : 'Organization created with a starter template'
        );
        setActiveOrgId(res.organization.id);
      }
      setModalOpen(false);
      await refreshOrganizations();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Save error', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t('confirmDelete'))) return;
    try {
      await apiFetch(`/api/organizations/${id}`, { method: 'DELETE' });
      notify(lang === 'ar' ? 'تم حذف المؤسسة' : 'Organization deleted');
      await refreshOrganizations();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Delete error', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#2B171A]">{t('navOrganizations')}</h1>
          <p className="text-sm text-[#7D5A5F] mt-1">
            {lang === 'ar'
              ? 'إدارة هوية مبادرة قلب المجتمع وإمكانية إضافة وتخصيص مؤسسات ومبادرات جديدة بهوية مستقلة'
              : 'Customize Heart of the Community branding and scale effortlessly to additional organizations'}
          </p>
        </div>

        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t('newOrganization')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {(organizations as OrgWithCounts[]).map((org) => {
          const isActive = activeOrg?.id === org.id;
          return (
            <div
              key={org.id}
              className={`bg-white rounded-3xl border-2 overflow-hidden shadow-xs transition-all ${
                isActive ? 'border-brand shadow-md' : 'border-[#F0D6D5]'
              }`}
            >
              {/* Color Brand Strip */}
              <div
                className="h-24 p-5 flex items-end justify-between relative"
                style={{
                  background: `linear-gradient(135deg, ${org.primary_color} 0%, ${org.primary_color}CC 100%)`,
                }}
              >
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-white shadow-md flex items-center justify-center overflow-hidden p-1.5">
                    {org.logo_url ? (
                      <img src={org.logo_url} alt="logo" className="w-full h-full object-contain" />
                    ) : (
                      <Building2 className="w-7 h-7" style={{ color: org.primary_color }} />
                    )}
                  </div>
                  <div className="text-white">
                    <h3 className="font-extrabold text-base leading-snug">{org.name_ar}</h3>
                    {org.name_en && (
                      <p className="text-xs opacity-85" dir="ltr">
                        {org.name_en}
                      </p>
                    )}
                  </div>
                </div>

                {isActive && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-xs font-extrabold shadow" style={{ color: org.primary_color }}>
                    <Check className="w-3.5 h-3.5" />
                    {t('activeOrgBadge')}
                  </span>
                )}
              </div>

              <div className="p-5 space-y-4">
                {(org.description_ar || org.description_en) && (
                  <p className="text-xs text-[#6B454B] leading-relaxed">
                    {lang === 'ar' ? org.description_ar : org.description_en || org.description_ar}
                  </p>
                )}

                {/* Palette Swatches + Prefix */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDF8F8] border border-[#F0D6D5] p-3 text-xs">
                  <div className="flex items-center gap-2">
                    {[org.primary_color, org.secondary_color, org.background_color, org.accent_color].map(
                      (color, idx) => (
                        <span
                          key={idx}
                          title={color}
                          className="w-6 h-6 rounded-full border border-black/15 shadow-xs"
                          style={{ backgroundColor: color }}
                        />
                      )
                    )}
                  </div>
                  <span className="font-mono font-extrabold text-brand bg-white px-2.5 py-1 rounded-lg border border-[#ECCACA]">
                    {org.code_prefix}-2026-XXXXXX
                  </span>
                </div>

                {/* Counts */}
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-[#FDF6F6] p-2.5">
                    <div className="text-base font-extrabold text-brand">
                      {org.certificates_count ?? 0}
                    </div>
                    <div className="text-[#7D5A5F]">{t('certificatesUnit')}</div>
                  </div>
                  <div className="rounded-xl bg-[#FDF6F6] p-2.5">
                    <div className="text-base font-extrabold text-brand">
                      {org.workshops_count ?? 0}
                    </div>
                    <div className="text-[#7D5A5F]">{t('totalWorkshops')}</div>
                  </div>
                  <div className="rounded-xl bg-[#FDF6F6] p-2.5">
                    <div className="text-base font-extrabold text-brand">
                      {org.participants_count ?? 0}
                    </div>
                    <div className="text-[#7D5A5F]">{t('totalParticipants')}</div>
                  </div>
                </div>

                {/* Meta */}
                <div className="flex flex-wrap gap-3 text-xs text-[#7D5A5F]">
                  {org.email && (
                    <span className="inline-flex items-center gap-1" dir="ltr">
                      <Mail className="w-3.5 h-3.5" />
                      {org.email}
                    </span>
                  )}
                  {org.website && (
                    <span className="inline-flex items-center gap-1" dir="ltr">
                      <Globe className="w-3.5 h-3.5" />
                      {org.website}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#F5E1E0]">
                  {!isActive ? (
                    <button
                      onClick={() => {
                        setActiveOrgId(org.id);
                        notify(
                          lang === 'ar'
                            ? `تم التبديل إلى ${org.name_ar}`
                            : `Switched to ${org.name_en || org.name_ar}`
                        );
                      }}
                      className="px-4 py-2 rounded-xl bg-brand bg-brand-hover text-white text-xs font-bold cursor-pointer"
                    >
                      {t('switchActiveOrg')}
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-emerald-700">
                      ✓ {t('activeOrgBadge')}
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(org)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F9E0DF]/70 hover:bg-[#F9E0DF] text-brand text-xs font-bold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t('edit')}</span>
                    </button>
                    {org.is_default !== 1 && (
                      <button
                        onClick={() => handleDelete(org.id)}
                        className="p-2 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#F0D6D5]">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#2B171A]">
                {editingId ? t('editOrganization') : t('newOrganization')}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('orgNameAr')} *
                  </label>
                  <input
                    required
                    value={form.name_ar}
                    onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('orgNameEn')}
                  </label>
                  <input
                    value={form.name_en}
                    onChange={(e) => setForm({ ...form, name_en: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('codePrefix')} *
                  </label>
                  <input
                    required
                    maxLength={8}
                    pattern="[A-Za-z0-9]{2,8}"
                    value={form.code_prefix}
                    onChange={(e) =>
                      setForm({ ...form, code_prefix: e.target.value.toUpperCase() })
                    }
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm font-mono"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('email')}
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('signerNameAr')}
                  </label>
                  <input
                    value={form.signer_name_ar}
                    onChange={(e) => setForm({ ...form, signer_name_ar: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('signerTitleAr')}
                  </label>
                  <input
                    value={form.signer_title_ar}
                    onChange={(e) => setForm({ ...form, signer_title_ar: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Brand Colors */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    { field: 'primary_color', label: t('primaryColor') },
                    { field: 'secondary_color', label: t('secondaryColor') },
                    { field: 'background_color', label: t('backgroundColor') },
                    { field: 'accent_color', label: t('accentColor') },
                  ] as const
                ).map((c) => (
                  <label
                    key={c.field}
                    className="rounded-xl border border-[#F0D6D5] bg-[#FDF9F9] p-2.5 flex flex-col gap-1"
                  >
                    <span className="text-[11px] font-bold text-[#5A353A]">{c.label}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={form[c.field]}
                        onChange={(e) => setForm({ ...form, [c.field]: e.target.value })}
                        className="w-7 h-7 cursor-pointer border-0 bg-transparent"
                      />
                      <span className="font-mono text-[11px]" dir="ltr">
                        {form[c.field]}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              {/* Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between rounded-xl border border-dashed border-[#DFBABA] p-3 cursor-pointer hover:bg-[#FDF6F6]">
                  <span className="text-xs font-bold text-[#4B2328]">
                    {form.logo_url ? '✓ ' : ''}
                    {t('uploadLogo')}
                  </span>
                  <Upload className="w-4 h-4 text-brand" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUpload(f, 'logo_url');
                    }}
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-dashed border-[#DFBABA] p-3 cursor-pointer hover:bg-[#FDF6F6]">
                  <span className="text-xs font-bold text-[#4B2328]">
                    {form.signature_url ? '✓ ' : ''}
                    {t('uploadSignature')}
                  </span>
                  <Upload className="w-4 h-4 text-brand" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUpload(f, 'signature_url');
                    }}
                  />
                </label>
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
