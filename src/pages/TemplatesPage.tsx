import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Columns3,
  Copy,
  Download,
  FileText,
  HeartHandshake,
  ImagePlus,
  Layers,
  Palette,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, downloadBlob } from '../lib/api';
import { CertificatePreview } from '../components/CertificatePreview';
import {
  CERTIFICATE_BODY_VARIABLES,
  CONTRIBUTOR_ROLES,
  type BgStyle,
  type BorderStyle,
  type CertificateRenderData,
  type CertificateType,
  type CertificateTypeConfig,
  type ElementSpacing,
  type LogoPosition,
  type MasterTemplate,
  type RecipientGender,
  type TemplateFont,
  TEMPLATE_FONTS,
  type Workshop,
} from '../../shared/types';

type StudioSection = 'master' | 'trainer' | 'participant' | 'contributor' | 'compare';
type MasterSubTab = 'identity' | 'assets' | 'layout';

export const TemplatesPage: React.FC = () => {
  const { lang, t, activeOrg, user, notify } = useApp();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';

  const [master, setMaster] = useState<MasterTemplate | null>(null);
  const [types, setTypes] = useState<CertificateTypeConfig[]>([]);
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [pdfBusyType, setPdfBusyType] = useState<CertificateType | null>(null);

  const [section, setSection] = useState<StudioSection>('master');
  const [masterSubTab, setMasterSubTab] = useState<MasterSubTab>('identity');

  // Per-workshop custom text editor state (used inside Participant Attendance section)
  const [selectedWorkshopId, setSelectedWorkshopId] = useState<string>('');
  const [workshopBodyFemale, setWorkshopBodyFemale] = useState<string>('');
  const [workshopBodyMale, setWorkshopBodyMale] = useState<string>('');
  const [activeBodyTarget, setActiveBodyTarget] = useState<'female' | 'male'>('female');
  const femaleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const maleTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Preview controls
  const [masterPreviewType, setMasterPreviewType] = useState<CertificateType>('participant');
  const [previewGender, setPreviewGender] = useState<RecipientGender>('female');
  const [previewRole, setPreviewRole] = useState('مصممة');
  const [previewContribHours, setPreviewContribHours] = useState(0);

  const loadMasterData = useCallback(async () => {
    if (!activeOrg) return;
    setLoading(true);
    try {
      const [res, wRes] = await Promise.all([
        apiFetch<{ master: MasterTemplate; types: CertificateTypeConfig[] }>(
          `/api/templates/master?organizationId=${activeOrg.id}`
        ),
        apiFetch<{ workshops: Workshop[] }>(
          `/api/workshops?organizationId=${activeOrg.id}`
        ),
      ]);
      setMaster(res.master);
      setTypes(res.types);
      setWorkshops(wRes.workshops);
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, lang, notify]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  const selectedWorkshop = useMemo(
    () => workshops.find((w) => String(w.id) === selectedWorkshopId) || null,
    [workshops, selectedWorkshopId]
  );

  // Sync workshop custom text draft whenever the selected workshop changes
  useEffect(() => {
    if (!selectedWorkshop) {
      setWorkshopBodyFemale('');
      setWorkshopBodyMale('');
      return;
    }
    setWorkshopBodyFemale(selectedWorkshop.custom_body_female_ar || '');
    setWorkshopBodyMale(selectedWorkshop.custom_body_male_ar || '');
  }, [selectedWorkshop]);

  const getTypeConfig = useCallback(
    (ct: CertificateType): CertificateTypeConfig | undefined =>
      types.find((x) => x.cert_type === ct),
    [types]
  );

  const updateTypeField = (
    ct: CertificateType,
    field: keyof CertificateTypeConfig,
    value: string | number
  ) => {
    setTypes((prev) =>
      prev.map((item) => (item.cert_type === ct ? { ...item, [field]: value } : item))
    );
  };

  const insertVariableIntoBody = (token: string, ct: CertificateType) => {
    const isWorkshopScope = ct === 'participant' && Boolean(selectedWorkshop);
    const targetRef = activeBodyTarget === 'male' ? maleTextareaRef.current : femaleTextareaRef.current;
    const cfg = getTypeConfig(ct);

    const currentVal = isWorkshopScope
      ? activeBodyTarget === 'male'
        ? workshopBodyMale
        : workshopBodyFemale
      : activeBodyTarget === 'male'
      ? cfg?.body_male_ar || ''
      : cfg?.body_female_ar || '';

    const start = targetRef?.selectionStart ?? currentVal.length;
    const end = targetRef?.selectionEnd ?? currentVal.length;
    const needsLeadSpace = start > 0 && !/\s$/.test(currentVal.slice(0, start));
    const needsTrailSpace = end < currentVal.length && !/^\s/.test(currentVal.slice(end));
    const insertion = `${needsLeadSpace ? ' ' : ''}${token}${needsTrailSpace ? ' ' : ''}`;
    const nextVal = currentVal.slice(0, start) + insertion + currentVal.slice(end);

    if (isWorkshopScope) {
      if (activeBodyTarget === 'male') {
        setWorkshopBodyMale(nextVal);
      } else {
        setWorkshopBodyFemale(nextVal);
      }
    } else {
      updateTypeField(
        ct,
        activeBodyTarget === 'male' ? 'body_male_ar' : 'body_female_ar',
        nextVal
      );
    }

    requestAnimationFrame(() => {
      if (targetRef) {
        targetRef.focus();
        const pos = start + insertion.length;
        targetRef.setSelectionRange(pos, pos);
      }
    });
  };

  const buildSampleData = useCallback(
    (ct: CertificateType, gender: RecipientGender): CertificateRenderData => {
      const prefix = activeOrg?.code_prefix || 'HOC';
      const today = new Date().toISOString().slice(0, 10);
      if (ct === 'trainer') {
        return {
          certificateCode: `${prefix}-${new Date().getFullYear()}-000001`,
          certType: 'trainer',
          recipientGender: gender,
          participantNameAr: gender === 'female' ? 'اسم المدربة' : 'اسم المدرب',
          participantNameEn: 'Trainer Name',
          workshopTitleAr: 'اسم الورشة التدريبية',
          workshopTitleEn: 'Workshop Title',
          roleTitle: gender === 'female' ? 'مدربة' : 'مدرب',
          trainerNameAr: gender === 'female' ? 'اسم المدربة' : 'اسم المدرب',
          trainerNameEn: 'Trainer Name',
          workshopDate: today,
          hours: 4,
          contributionHours: 0,
          issuedAt: today,
          verifyUrl: `${window.location.origin}/verify/${prefix}-${new Date().getFullYear()}-000001`,
          orgNameAr: activeOrg?.name_ar || 'مبادرة قلب المجتمع',
          orgNameEn: activeOrg?.name_en || 'Heart of the Community Initiative',
          orgLogoUrl: activeOrg?.logo_url || '',
          orgSignatureUrl: activeOrg?.signature_url || '',
        };
      }
      if (ct === 'participant') {
        const useWorkshop = section === 'participant' ? selectedWorkshop : null;
        const customBodyDraft = useWorkshop
          ? gender === 'male'
            ? workshopBodyMale.trim() || workshopBodyFemale.trim()
            : workshopBodyFemale.trim() || workshopBodyMale.trim()
          : '';
        return {
          certificateCode: `${prefix}-${new Date().getFullYear()}-000002`,
          certType: 'participant',
          recipientGender: gender,
          participantNameAr: gender === 'female' ? 'اسم المشاركة' : 'اسم المشارك',
          participantNameEn: 'Participant Name',
          workshopTitleAr: useWorkshop?.title_ar || 'اسم الورشة التدريبية',
          workshopTitleEn: useWorkshop?.title_en || 'Workshop Title',
          roleTitle: '',
          trainerNameAr: useWorkshop?.trainer_name_ar || 'اسم المدرب',
          trainerNameEn: useWorkshop?.trainer_name_en || '',
          workshopDate: useWorkshop?.date || today,
          hours: useWorkshop?.hours ?? 4,
          contributionHours: 0,
          issuedAt: today,
          verifyUrl: `${window.location.origin}/verify/${prefix}-${new Date().getFullYear()}-000002`,
          orgNameAr: activeOrg?.name_ar || 'مبادرة قلب المجتمع',
          orgNameEn: activeOrg?.name_en || 'Heart of the Community Initiative',
          orgLogoUrl: activeOrg?.logo_url || '',
          orgSignatureUrl: activeOrg?.signature_url || '',
          customBodyAr: customBodyDraft,
        };
      }
      return {
        certificateCode: `${prefix}-${new Date().getFullYear()}-000003`,
        certType: 'contributor',
        recipientGender: gender,
        participantNameAr: gender === 'female' ? 'اسم المساهمة' : 'اسم المساهم',
        participantNameEn: 'Contributor Name',
        workshopTitleAr: activeOrg?.name_ar || 'مبادرة قلب المجتمع',
        workshopTitleEn: activeOrg?.name_en || 'Heart of the Community Initiative',
        roleTitle: gender === 'female' ? previewRole : 'عضو فريق العمل',
        trainerNameAr: '',
        trainerNameEn: '',
        workshopDate: today,
        hours: 0,
        contributionHours: previewContribHours,
        issuedAt: today,
        verifyUrl: `${window.location.origin}/verify/${prefix}-${new Date().getFullYear()}-000003`,
        orgNameAr: activeOrg?.name_ar || 'مبادرة قلب المجتمع',
        orgNameEn: activeOrg?.name_en || 'Heart of the Community Initiative',
        orgLogoUrl: activeOrg?.logo_url || '',
        orgSignatureUrl: activeOrg?.signature_url || '',
      };
    },
    [
      activeOrg,
      previewRole,
      previewContribHours,
      section,
      selectedWorkshop,
      workshopBodyFemale,
      workshopBodyMale,
    ]
  );

  const handleSaveMaster = async () => {
    if (!master || !activeOrg) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ master: MasterTemplate; types: CertificateTypeConfig[] }>(
        '/api/templates/master',
        {
          method: 'PUT',
          body: JSON.stringify({ ...master, organization_id: activeOrg.id }),
        }
      );
      setMaster(res.master);
      setTypes(res.types);
      notify(
        lang === 'ar'
          ? 'تم حفظ التصميم الرئيسي الموحد وتطبيقه على الشهادات الثلاث'
          : 'Master Template saved and applied to all 3 certificate types'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveType = async (ct: CertificateType) => {
    if (ct === 'participant' && selectedWorkshop) {
      setSaving(true);
      try {
        const res = await apiFetch<{ workshop: Workshop }>(
          `/api/workshops/${selectedWorkshop.id}/certificate-text`,
          {
            method: 'PUT',
            body: JSON.stringify({
              custom_body_female_ar: workshopBodyFemale.trim(),
              custom_body_male_ar: workshopBodyMale.trim(),
            }),
          }
        );
        setWorkshops((prev) =>
          prev.map((w) => (w.id === res.workshop.id ? { ...w, ...res.workshop } : w))
        );
        notify(
          lang === 'ar'
            ? workshopBodyFemale.trim() || workshopBodyMale.trim()
              ? `تم حفظ النص المخصص لورشة «${selectedWorkshop.title_ar}» بنجاح`
              : `تمت إعادة ورشة «${selectedWorkshop.title_ar}» إلى النص العام للقالب`
            : 'Workshop certificate text saved successfully'
        );
      } catch (err) {
        notify(err instanceof ApiError ? err.getLocalized(lang) : 'Save error', 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    const cfg = getTypeConfig(ct);
    if (!cfg || !activeOrg) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ master: MasterTemplate; types: CertificateTypeConfig[] }>(
        `/api/templates/types/${ct}`,
        {
          method: 'PUT',
          body: JSON.stringify({ ...cfg, organization_id: activeOrg.id }),
        }
      );
      setMaster(res.master);
      setTypes(res.types);
      notify(
        lang === 'ar'
          ? 'تم حفظ نص الشهادة العام وتطبيقه على جميع الورش بنجاح'
          : 'Certificate type text saved independently'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!activeOrg) return;
    const confirmed = window.confirm(
      lang === 'ar'
        ? 'هل تريد استعادة التصميم الرئيسي الافتراضي ونصوص الشهادات الثلاث لهوية قلب المجتمع؟'
        : 'Restore default Heart of the Community Master Template and all 3 certificate texts?'
    );
    if (!confirmed) return;

    setResetting(true);
    try {
      const res = await apiFetch<{ master: MasterTemplate; types: CertificateTypeConfig[] }>(
        '/api/templates/master/reset',
        {
          method: 'POST',
          body: JSON.stringify({ organization_id: activeOrg.id }),
        }
      );
      setMaster(res.master);
      setTypes(res.types);
      notify(
        lang === 'ar'
          ? 'تمت استعادة التصميم الافتراضي لمبادرة قلب المجتمع'
          : 'Default Master Template restored'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Reset error', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleUploadAsset = async (
    file: File,
    field: 'logo_url' | 'signature_url' | 'seal_url'
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: fd,
      });
      setMaster((prev) => (prev ? { ...prev, [field]: res.url } : null));
      notify(
        lang === 'ar'
          ? 'تم رفع الصورة وتطبيقها على الشهادات الثلاث — لا تنسَ حفظ التعديلات'
          : 'Asset uploaded and applied across all 3 types — remember to save'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Upload failed', 'error');
    }
  };

  const handleDownloadSamplePdf = async (ct: CertificateType) => {
    if (!master || !activeOrg) return;
    const cfg = getTypeConfig(ct);
    if (!cfg) return;
    setPdfBusyType(ct);
    try {
      const sample = buildSampleData(ct, previewGender);
      await downloadBlob('/api/templates/master/preview-pdf', `HeartCommunity-${ct}-Sample.pdf`, {
        method: 'POST',
        body: JSON.stringify({
          organization_id: activeOrg.id,
          cert_type: ct,
          gender: previewGender,
          master,
          typeConfig: cfg,
          sampleNameAr: sample.participantNameAr,
          sampleNameEn: sample.participantNameEn,
          sampleWorkshopAr: sample.workshopTitleAr,
          sampleRoleTitle: sample.roleTitle,
          sampleTrainerAr: sample.trainerNameAr,
          sampleDate: sample.workshopDate,
          sampleHours: sample.hours,
          sampleContributionHours: sample.contributionHours,
          customBodyAr: sample.customBodyAr || '',
        }),
      });
      notify(lang === 'ar' ? 'تم تنزيل نموذج PDF التجريبي بنجاح' : 'Sample PDF downloaded');
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'PDF error', 'error');
    } finally {
      setPdfBusyType(null);
    }
  };

  const activePreviewType: CertificateType =
    section === 'trainer' || section === 'participant' || section === 'contributor'
      ? section
      : masterPreviewType;

  const activeTypeConfig = getTypeConfig(activePreviewType);
  const sampleData = useMemo(
    () => buildSampleData(activePreviewType, previewGender),
    [buildSampleData, activePreviewType, previewGender]
  );

  if (loading || !master) {
    return <div className="text-center py-20 text-brand font-bold">{t('loading')}</div>;
  }

  const trainerCfg = getTypeConfig('trainer');
  const participantCfg = getTypeConfig('participant');
  const contributorCfg = getTypeConfig('contributor');

  const navCards: Array<{
    id: StudioSection;
    titleAr: string;
    titleEn: string;
    subAr: string;
    subEn: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'master',
      titleAr: 'التصميم الرئيسي الموحد',
      titleEn: 'Unified Master Template',
      subAr: 'الألوان، الإطار، التوقيع، الختم، الخطوط',
      subEn: 'Shared visual identity for all 3 types',
      icon: Layers,
    },
    {
      id: 'trainer',
      titleAr: 'شهادة شكر وتقدير للمدربين',
      titleEn: 'Trainers Appreciation',
      subAr: 'نصوص المدربين والمدربات',
      subEn: 'Trainer certificate wording',
      icon: Award,
    },
    {
      id: 'participant',
      titleAr: 'شهادة حضور للمشاركين',
      titleEn: 'Participants Attendance',
      subAr: 'نصوص إثبات الحضور والساعات',
      subEn: 'Attendance & hours wording',
      icon: UserCheck,
    },
    {
      id: 'contributor',
      titleAr: 'شهادة شكر وتقدير للمساهمين',
      titleEn: 'Contributors & Team',
      subAr: 'فريق العمل، المصممة، الميسّرة...',
      subEn: 'Team & contributor roles',
      icon: HeartHandshake,
    },
    {
      id: 'compare',
      titleAr: 'مقارنة الشهادات الثلاث',
      titleEn: 'Side-by-Side Comparison',
      subAr: 'معاينة الأنواع الثلاثة معاً',
      subEn: 'Compare all 3 side by side',
      icon: Columns3,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F9E0DF] text-brand text-xs font-extrabold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar'
                ? 'تصميم واحد • هوية واحدة (#722731 و #F9E0DF) • ثلاثة أنواع من المحتوى'
                : 'One Design • One Identity (#722731 & #F9E0DF) • Three Certificate Types'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#2B171A]">{t('navTemplates')}</h1>
          <p className="text-sm text-[#7D5A5F] mt-1">
            {lang === 'ar'
              ? 'أي تعديل على التصميم الرئيسي الموحد ينعكس تلقائياً على الشهادات الثلاث، بينما يمكنك تخصيص نصوص كل نوع بشكل مستقل.'
              : 'Changes to the shared Master Template apply automatically to all 3 certificate types, while each type’s wording can be edited independently.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <button
              onClick={handleResetDefault}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-[#ECCACA] hover:bg-[#FDF6F6] text-xs font-bold text-[#5A353A] cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4 text-brand" />
              <span>{lang === 'ar' ? 'استعادة التصميم الافتراضي' : 'Reset to Default'}</span>
            </button>
          )}

          {section !== 'compare' && (
            <button
              onClick={() => handleDownloadSamplePdf(activePreviewType)}
              disabled={pdfBusyType !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F9E0DF] hover:bg-[#F2CECC] text-brand text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {pdfBusyType
                  ? t('loading')
                  : lang === 'ar'
                  ? 'تنزيل PDF تجريبي'
                  : 'Download Sample PDF'}
              </span>
            </button>
          )}

          {isAdmin && section === 'master' && (
            <button
              onClick={handleSaveMaster}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('loading') : lang === 'ar' ? 'حفظ التصميم الموحد' : 'Save Master'}</span>
            </button>
          )}

          {isAdmin && (section === 'trainer' || section === 'participant' || section === 'contributor') && (
            <button
              onClick={() => handleSaveType(section)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? t('loading')
                  : section === 'participant' && selectedWorkshop
                  ? lang === 'ar'
                    ? 'حفظ نص هذه الورشة'
                    : 'Save Workshop Text'
                  : lang === 'ar'
                  ? 'حفظ نص الشهادة'
                  : 'Save Text'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Section Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {navCards.map((card) => {
          const Icon = card.icon;
          const active = section === card.id;
          return (
            <button
              key={card.id}
              onClick={() => setSection(card.id)}
              className={`rounded-2xl p-4 text-start border-2 transition-all cursor-pointer flex flex-col gap-1.5 ${
                active
                  ? 'border-brand bg-brand text-white shadow-md'
                  : 'border-[#F0D6D5] bg-white hover:border-brand/50 hover:bg-[#FDF8F8] text-[#2B171A]'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-5 h-5 ${active ? 'text-[#F9E0DF]' : 'text-brand'}`} />
                {card.id === 'master' && (
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      active ? 'bg-white/20 text-white' : 'bg-[#F9E0DF] text-brand'
                    }`}
                  >
                    MASTER
                  </span>
                )}
              </div>
              <div className="font-extrabold text-sm leading-snug mt-1">
                {lang === 'ar' ? card.titleAr : card.titleEn}
              </div>
              <div className={`text-[11px] leading-snug ${active ? 'text-[#F9E0DF]/90' : 'text-[#7D5A5F]'}`}>
                {lang === 'ar' ? card.subAr : card.subEn}
              </div>
            </button>
          );
        })}
      </div>

      {/* ======================== VIEW: SIDE-BY-SIDE COMPARISON ======================== */}
      {section === 'compare' && trainerCfg && participantCfg && contributorCfg && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl p-5 border border-[#F0D6D5] shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[#2B171A]">
                {lang === 'ar'
                  ? 'مقارنة الشهادات الثلاث جنبًا إلى جنب (التصميم الرئيسي الموحد)'
                  : 'Side-by-Side Comparison of All 3 Certificate Types'}
              </h2>
              <p className="text-xs text-[#7D5A5F] mt-0.5">
                {lang === 'ar'
                  ? 'تحقق من تطابق الألوان والإطار والخلفية والخطوط والشعار ورمز QR، واختلاف العنوان والنصوص لكل نوع بدقة.'
                  : 'Verify identical colors, frame, background, fonts, logo & QR with distinct titles and texts.'}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-[#FDF6F6] border border-[#ECCACA] p-1 text-xs font-bold">
              <button
                onClick={() => setPreviewGender('female')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  previewGender === 'female' ? 'bg-brand text-white' : 'text-[#5A353A]'
                }`}
              >
                {lang === 'ar' ? 'صيغة المؤنث' : 'Feminine'}
              </button>
              <button
                onClick={() => setPreviewGender('male')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  previewGender === 'male' ? 'bg-brand text-white' : 'text-[#5A353A]'
                }`}
              >
                {lang === 'ar' ? 'صيغة المذكر' : 'Masculine'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {(
              [
                {
                  type: 'trainer' as CertificateType,
                  cfg: trainerCfg,
                  badgeAr: '1) مدربة — شهادة شكر وتقدير للمدربين',
                  badgeEn: '1) Trainer Appreciation',
                },
                {
                  type: 'participant' as CertificateType,
                  cfg: participantCfg,
                  badgeAr: '2) مشاركة — شهادة حضور للمشاركين',
                  badgeEn: '2) Participant Attendance',
                },
                {
                  type: 'contributor' as CertificateType,
                  cfg: contributorCfg,
                  badgeAr: '3) مصممة — شهادة شكر وتقدير للمساهمين',
                  badgeEn: '3) Contributor Appreciation',
                },
              ] as const
            ).map((item) => {
              const data = buildSampleData(item.type, previewGender);
              return (
                <div
                  key={item.type}
                  className="bg-white rounded-2xl border border-[#F0D6D5] shadow-xs overflow-hidden flex flex-col"
                >
                  <div className="px-4 py-3 bg-[#FDF6F6] border-b border-[#F0D6D5] flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-brand">
                      {lang === 'ar' ? item.badgeAr : item.badgeEn}
                    </span>
                    <button
                      onClick={() => handleDownloadSamplePdf(item.type)}
                      disabled={pdfBusyType !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                  </div>
                  <div className="p-3 bg-[#F6EDED]">
                    <CertificatePreview master={master} typeConfig={item.cfg} data={data} />
                  </div>
                  <div className="p-3.5 text-xs text-[#5A353A] flex items-center justify-between border-t border-[#FAF0F0]">
                    <span className="font-bold">{data.participantNameAr}</span>
                    <button
                      onClick={() => setSection(item.type)}
                      className="text-brand font-bold hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'تعديل نص هذا النوع ←' : 'Edit text →'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================== VIEW: MASTER TEMPLATE OR TYPE EDITOR ======================== */}
      {section !== 'compare' && activeTypeConfig && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Controls Column */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-[#F0D6D5] shadow-xs overflow-hidden">
            {section === 'master' ? (
              <>
                {/* Master Template Sub-Tabs */}
                <div className="grid grid-cols-3 border-b border-[#F5E1E0] bg-[#FDF9F9] text-xs font-bold">
                  {(
                    [
                      { id: 'identity', labelAr: 'الهوية والألوان', labelEn: 'Colors & Frame', icon: Palette },
                      { id: 'assets', labelAr: 'التوقيع والختم', labelEn: 'Signature & Seal', icon: ImagePlus },
                      { id: 'layout', labelAr: 'التوزيع والأحجام', labelEn: 'Spacing & Sizes', icon: Sliders },
                    ] as const
                  ).map((tb) => {
                    const Icon = tb.icon;
                    const active = masterSubTab === tb.id;
                    return (
                      <button
                        key={tb.id}
                        onClick={() => setMasterSubTab(tb.id)}
                        className={`py-3 px-2 flex flex-col items-center gap-1 border-b-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-brand text-brand bg-white'
                            : 'border-transparent text-[#7D5A5F] hover:text-brand'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="truncate max-w-full">
                          {lang === 'ar' ? tb.labelAr : tb.labelEn}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="p-5 space-y-4 max-h-[680px] overflow-y-auto">
                  {/* Direct Shortcut to Edit Attendance Certificate Body Text */}
                  <div className="rounded-xl bg-[#FDF6F6] border border-[#ECCACA] p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-brand mt-0.5 shrink-0" />
                      <div className="text-xs text-[#4B2328]">
                        <div className="font-extrabold text-brand">
                          {lang === 'ar'
                            ? 'تعديل النص الوصفي أسفل اسم المشاركة'
                            : 'Edit Attendance Certificate Paragraph'}
                        </div>
                        <p className="text-[11px] text-[#7D5A5F] mt-0.5">
                          {lang === 'ar'
                            ? 'حرّري فقرة شهادة الحضور لجميع الورش مرة واحدة أو خصصي نصاً مختلفاً لكل ورشة.'
                            : 'Edit the global attendance wording once or customize it per workshop.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('participant')}
                      className="px-3 py-1.5 rounded-lg bg-brand bg-brand-hover text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {lang === 'ar' ? 'تحرير النص' : 'Edit Text'}
                    </button>
                  </div>

                  {masterSubTab === 'identity' && (
                    <>
                      {/* Official Brand Palette Quick Restore */}
                      <div className="rounded-xl bg-[#F9E0DF]/55 border border-[#ECCACA] p-3.5 flex items-center justify-between gap-2">
                        <div className="text-xs text-[#4B2328]">
                          <div className="font-extrabold">
                            {lang === 'ar' ? 'لوحة ألوان مبادرة قلب المجتمع المعتمدة' : 'Approved Heart of the Community Palette'}
                          </div>
                          <div className="font-mono text-[11px] text-brand mt-0.5" dir="ltr">
                            #722731 • #F9E0DF • #FFFFFF
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setMaster({
                              ...master,
                              primary_color: '#722731',
                              secondary_color: '#F9E0DF',
                              background_color: '#FFFFFF',
                              accent_color: '#C89B3C',
                              text_color: '#2B171A',
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-white border border-[#ECCACA] text-[11px] font-bold text-brand hover:bg-[#F9E0DF] cursor-pointer shrink-0"
                        >
                          {lang === 'ar' ? 'تطبيق الألوان الرسمية' : 'Apply Official'}
                        </button>
                      </div>

                      {/* Color Pickers */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {(
                          [
                            { field: 'primary_color', label: lang === 'ar' ? 'العنابي الرئيسي' : 'Burgundy' },
                            { field: 'secondary_color', label: lang === 'ar' ? 'الزهري الفاتح' : 'Baby Pink' },
                            { field: 'background_color', label: lang === 'ar' ? 'الخلفية البيضاء' : 'White Surface' },
                            { field: 'accent_color', label: lang === 'ar' ? 'لمسة ذهبية خفيفة' : 'Subtle Gold' },
                            { field: 'text_color', label: lang === 'ar' ? 'لون النص' : 'Text Color' },
                          ] as const
                        ).map((c) => (
                          <label
                            key={c.field}
                            className="flex flex-col gap-1 rounded-xl border border-[#F0D6D5] p-2.5 bg-[#FDF9F9]"
                          >
                            <span className="text-[11px] font-bold text-[#5A353A]">{c.label}</span>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={master[c.field]}
                                onChange={(e) => setMaster({ ...master, [c.field]: e.target.value })}
                                className="w-8 h-7 cursor-pointer border-0 bg-transparent"
                              />
                              <span className="font-mono text-[11px] text-[#7D5A5F]" dir="ltr">
                                {master[c.field]}
                              </span>
                            </div>
                          </label>
                        ))}
                      </div>

                      {/* Frame Style */}
                      <div>
                        <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                          {lang === 'ar' ? 'نمط الإطار العنابي' : 'Frame Style'}
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'royal_double', ar: 'إطار مزدوج فاخر', en: 'Royal Double' },
                              { id: 'classic_ornate', ar: 'إطار كلاسيكي مزخرف', en: 'Classic Ornate' },
                              { id: 'clean_ribbon', ar: 'إطار عصري بشريط', en: 'Clean Ribbon' },
                              { id: 'geometric_gold', ar: 'إطار هندسي ذهبي', en: 'Geometric Gold' },
                              { id: 'soft_arch', ar: 'إطار قوسي ناعم', en: 'Soft Arch' },
                            ] as Array<{ id: BorderStyle; ar: string; en: string }>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setMaster({ ...master, border_style: opt.id })}
                              className={`rounded-xl border px-2.5 py-2.5 text-xs font-bold cursor-pointer ${
                                master.border_style === opt.id
                                  ? 'border-brand bg-[#F9E0DF] text-brand'
                                  : 'border-[#E7CBCB] text-[#5A353A] hover:bg-[#FDF6F6]'
                              }`}
                            >
                              {lang === 'ar' ? opt.ar : opt.en}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Background Style */}
                      <div>
                        <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                          {lang === 'ar' ? 'أسلوب الخلفية (الزهري والأبيض)' : 'Background Style'}
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'soft_blush_white', ar: 'زهري ناعم + أبيض', en: 'Soft Blush + White' },
                              { id: 'pure_white_blush_frame', ar: 'أبيض نقي + حواف زهرية', en: 'Pure White Frame' },
                              { id: 'blush_gradient', ar: 'تدرج زهري هادئ', en: 'Blush Radial' },
                            ] as Array<{ id: BgStyle; ar: string; en: string }>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setMaster({ ...master, bg_style: opt.id })}
                              className={`rounded-xl border px-2.5 py-2.5 text-xs font-bold cursor-pointer ${
                                master.bg_style === opt.id
                                  ? 'border-brand bg-[#F9E0DF] text-brand'
                                  : 'border-[#E7CBCB] text-[#5A353A] hover:bg-[#FDF6F6]'
                              }`}
                            >
                              {lang === 'ar' ? opt.ar : opt.en}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Font Family */}
                      <div>
                        <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                          {lang === 'ar' ? 'الخط العربي الموحد' : 'Unified Arabic Font'}
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {TEMPLATE_FONTS.map((f: TemplateFont) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setMaster({ ...master, font_family: f })}
                              className={`rounded-xl border px-3 py-2.5 text-xs font-bold cursor-pointer ${
                                master.font_family === f
                                  ? 'border-brand bg-[#F9E0DF] text-brand'
                                  : 'border-[#E7CBCB] text-[#5A353A] hover:bg-[#FDF6F6]'
                              }`}
                              style={{ fontFamily: f }}
                            >
                              {({
                                Cairo: 'Cairo — كايرو',
                                Tajawal: 'Tajawal — تجوال',
                                Amiri: 'Amiri — أميري',
                                Almarai: 'Almarai — المراعي',
                                Changa: 'Changa — تشانجا',
                                'El Messiri': 'El Messiri — المصري',
                                'IBM Plex Sans Arabic': 'IBM Plex Sans Arabic — آي بي إم',
                                Mada: 'Mada — مدى',
                                'Noto Kufi Arabic': 'Noto Kufi Arabic — نوتو كوفي',
                                'Noto Naskh Arabic': 'Noto Naskh Arabic — نوتو نسخ',
                              } satisfies Record<TemplateFont, string>)[f]}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {masterSubTab === 'assets' && (
                    <>
                      {/* Asset Uploaders: Signature & Seal (Certificate Logo Removed) */}
                      <div className="space-y-3">
                        {(
                          [
                            { field: 'signature_url', ar: 'صورة توقيع مخصصة (اختياري — يُعرض التوقيع الخطي لاسم ماريا الآغا افتراضياً)', en: 'Custom Signature Image (Optional)' },
                            { field: 'seal_url', ar: 'صورة ختم المبادرة الرسمي', en: 'Official Seal Image' },
                          ] as const
                        ).map((item) => (
                          <div
                            key={item.field}
                            className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#DFBABA] bg-[#FDF9F9] p-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#4B2328]">
                                {lang === 'ar' ? item.ar : item.en}
                              </div>
                              <div className="text-[11px] text-[#8A676C] truncate mt-0.5">
                                {master[item.field]
                                  ? `✓ ${master[item.field]}`
                                  : lang === 'ar'
                                  ? 'يُستخدم التصميم الرسمي الافتراضي'
                                  : 'Using official default emblem'}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {master[item.field] && (
                                <button
                                  type="button"
                                  onClick={() => setMaster({ ...master, [item.field]: '' })}
                                  className="text-xs text-red-700 font-bold hover:underline cursor-pointer"
                                >
                                  {t('delete')}
                                </button>
                              )}
                              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E7CBCB] text-xs font-bold text-brand hover:bg-[#F9E0DF]/50 cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                <span>{lang === 'ar' ? 'رفع' : 'Upload'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadAsset(f, item.field);
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Signer Text */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-xs font-bold text-[#4B2328] mb-1">
                            {lang === 'ar' ? 'اسم الجهة / المسؤول الموقّع' : 'Signer Name'}
                          </label>
                          <input
                            value={master.signer_name_ar}
                            onChange={(e) => setMaster({ ...master, signer_name_ar: e.target.value })}
                            className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#4B2328] mb-1">
                            {lang === 'ar' ? 'المسمى الوظيفي للموقّع' : 'Signer Title'}
                          </label>
                          <input
                            value={master.signer_title_ar}
                            onChange={(e) => setMaster({ ...master, signer_title_ar: e.target.value })}
                            className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                      <label className="flex items-center justify-between gap-3 rounded-xl border border-[#F0D6D5] p-3 hover:bg-[#FDF8F8] cursor-pointer">
                        <span className="text-xs font-bold text-[#2B171A]">
                          {lang === 'ar' ? 'إظهار توقيع واسم الموقّع والمسمى الوظيفي' : 'Show signer name and title'}
                        </span>
                        <input
                          type="checkbox"
                          checked={master.show_signer === 1}
                          onChange={(e) => setMaster({ ...master, show_signer: e.target.checked ? 1 : 0 })}
                          className="w-4 h-4 accent-[#722731]"
                        />
                      </label>
                    </>
                  )}

                  {masterSubTab === 'layout' && (
                    <>
                      {/* Spacing */}
                      <div>
                        <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                          {lang === 'ar' ? 'توزيع ومساحات العناصر' : 'Element Spacing'}
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'compact', ar: 'مضغوط', en: 'Compact' },
                              { id: 'balanced', ar: 'متوازن (موصى به)', en: 'Balanced' },
                              { id: 'spacious', ar: 'واسع', en: 'Spacious' },
                            ] as Array<{ id: ElementSpacing; ar: string; en: string }>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setMaster({ ...master, element_spacing: opt.id })}
                              className={`rounded-xl border px-2.5 py-2 text-xs font-bold cursor-pointer ${
                                master.element_spacing === opt.id
                                  ? 'border-brand bg-[#F9E0DF] text-brand'
                                  : 'border-[#E7CBCB] text-[#5A353A]'
                              }`}
                            >
                              {lang === 'ar' ? opt.ar : opt.en}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Font Size Sliders */}
                      <div className="space-y-3">
                        {[
                          {
                            field: 'title_size' as const,
                            label: lang === 'ar' ? 'حجم عنوان الشهادة' : 'Title Font Size',
                            min: 28,
                            max: 50,
                          },
                          {
                            field: 'name_size' as const,
                            label: lang === 'ar' ? 'حجم اسم المستفيد (العنصر الأبرز)' : 'Recipient Name Size',
                            min: 28,
                            max: 48,
                          },
                          {
                            field: 'body_size' as const,
                            label: lang === 'ar' ? 'حجم نص الشهادة' : 'Body Font Size',
                            min: 14,
                            max: 21,
                          },
                          {
                            field: 'intro_size' as const,
                            label: lang === 'ar' ? 'حجم السطر التمهيدي' : 'Intro Line Font Size',
                            min: 13,
                            max: 36,
                          },
                          {
                            field: 'signer_name_size' as const,
                            label: lang === 'ar' ? 'حجم اسم الموقّع' : 'Signer Name Font Size',
                            min: 18,
                            max: 48,
                          },
                          {
                            field: 'signer_title_size' as const,
                            label: lang === 'ar' ? 'حجم المسمى الوظيفي' : 'Signer Title Font Size',
                            min: 10,
                            max: 24,
                          },
                        ].map((s) => (
                          <div key={s.field} className="rounded-xl border border-[#F0D6D5] p-3">
                            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                              <span className="text-[#4B2328]">{s.label}</span>
                              <span className="font-mono text-brand">{master[s.field]}px</span>
                            </div>
                            <input
                              type="range"
                              min={s.min}
                              max={s.max}
                              value={master[s.field]}
                              onChange={(e) =>
                                setMaster({ ...master, [s.field]: Number(e.target.value) })
                              }
                              className="w-full accent-[#722731]"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="space-y-3">
                        <div>
                          <div className="text-xs font-bold text-[#4B2328]">
                            {lang === 'ar' ? 'تحريك النصوص داخل الشهادة' : 'Vertical Text Position'}
                          </div>
                          <div className="text-[11px] text-[#8A676C] mt-0.5">
                            {lang === 'ar' ? 'القيمة السالبة ترفع العنصر والموجبة تخفضه.' : 'Negative values move items up; positive values move them down.'}
                          </div>
                        </div>
                        {(
                          [
                            { field: 'header_offset_y', label: lang === 'ar' ? 'اسم المبادرة أعلى الشهادة' : 'Initiative Header' },
                            { field: 'title_offset_y', label: lang === 'ar' ? 'عنوان الشهادة' : 'Certificate Title' },
                            { field: 'intro_offset_y', label: lang === 'ar' ? 'السطر التمهيدي' : 'Intro Line' },
                            { field: 'name_offset_y', label: lang === 'ar' ? 'اسم المستفيد' : 'Recipient Name' },
                            { field: 'body_offset_y', label: lang === 'ar' ? 'نص الشهادة' : 'Certificate Body' },
                            { field: 'metadata_offset_y', label: lang === 'ar' ? 'بيانات الورشة والساعات' : 'Workshop Details' },
                            { field: 'signer_offset_y', label: lang === 'ar' ? 'قسم التوقيع' : 'Signature Block' },
                          ] as const
                        ).map((position) => (
                          <div key={position.field} className="rounded-xl border border-[#F0D6D5] p-3">
                            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                              <span className="text-[#4B2328]">{position.label}</span>
                              <span className="font-mono text-brand" dir="ltr">
                                {master[position.field] > 0 ? `+${master[position.field]}` : master[position.field]}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-120}
                              max={120}
                              step={1}
                              value={master[position.field]}
                              onChange={(e) =>
                                setMaster({ ...master, [position.field]: Number(e.target.value) })
                              }
                              className="w-full accent-[#722731]"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="space-y-3">
                        <div>
                          <div className="text-xs font-bold text-[#4B2328]">
                            {lang === 'ar' ? 'بطاقات الورشة والساعات والتاريخ' : 'Workshop, Hours, and Date Badges'}
                          </div>
                          <div className="text-[11px] text-[#8A676C] mt-0.5">
                            {lang === 'ar' ? 'تحكم بلون خلفية كل بطاقة وحجمها وموضعها بشكل مستقل.' : 'Set each badge background, size, and vertical position independently.'}
                          </div>
                        </div>
                        {(
                          [
                            {
                              label: lang === 'ar' ? 'الورشة' : 'Workshop',
                              colorField: 'workshop_chip_color',
                              scaleField: 'workshop_chip_scale',
                              offsetField: 'workshop_chip_offset_y',
                            },
                            {
                              label: lang === 'ar' ? 'عدد الساعات' : 'Hours',
                              colorField: 'hours_chip_color',
                              scaleField: 'hours_chip_scale',
                              offsetField: 'hours_chip_offset_y',
                            },
                            {
                              label: lang === 'ar' ? 'التاريخ' : 'Date',
                              colorField: 'date_chip_color',
                              scaleField: 'date_chip_scale',
                              offsetField: 'date_chip_offset_y',
                            },
                          ] as const
                        ).map((badge) => (
                          <div key={badge.colorField} className="space-y-2 rounded-xl border border-[#F0D6D5] p-3">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-xs font-bold text-[#4B2328]">{badge.label}</span>
                              <input
                                type="color"
                                value={master[badge.colorField]}
                                aria-label={`${badge.label} ${lang === 'ar' ? 'لون الخلفية' : 'background color'}`}
                                onChange={(e) =>
                                  setMaster({ ...master, [badge.colorField]: e.target.value })
                                }
                                className="w-9 h-8 cursor-pointer border-0 bg-transparent"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                                <span>{lang === 'ar' ? 'حجم البطاقة' : 'Badge Size'}</span>
                                <span className="font-mono text-brand">{master[badge.scaleField]}%</span>
                              </div>
                              <input
                                type="range"
                                min={70}
                                max={160}
                                value={master[badge.scaleField]}
                                onChange={(e) =>
                                  setMaster({ ...master, [badge.scaleField]: Number(e.target.value) })
                                }
                                className="w-full accent-[#722731]"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                                <span>{lang === 'ar' ? 'الموضع الرأسي' : 'Vertical Position'}</span>
                                <span className="font-mono text-brand" dir="ltr">
                                  {master[badge.offsetField] > 0
                                    ? `+${master[badge.offsetField]}`
                                    : master[badge.offsetField]}px
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-120}
                                max={120}
                                value={master[badge.offsetField]}
                                onChange={(e) =>
                                  setMaster({ ...master, [badge.offsetField]: Number(e.target.value) })
                                }
                                className="w-full accent-[#722731]"
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Visibility Toggles */}
                      <div className="space-y-2 pt-1">
                        {(
                          [
                            { field: 'show_qr', label: t('showQr') },
                            { field: 'show_code', label: t('showCode') },
                            { field: 'show_seal', label: t('showSeal') },
                            { field: 'show_border_pattern', label: t('showBorderPattern') },
                          ] as const
                        ).map((item) => (
                          <label
                            key={item.field}
                            className="flex items-center justify-between rounded-xl border border-[#F0D6D5] p-3 hover:bg-[#FDF8F8] cursor-pointer"
                          >
                            <span className="text-xs font-bold text-[#2B171A]">{item.label}</span>
                            <input
                              type="checkbox"
                              checked={master[item.field] === 1}
                              onChange={(e) =>
                                setMaster({ ...master, [item.field]: e.target.checked ? 1 : 0 })
                              }
                              className="w-4 h-4 accent-[#722731]"
                            />
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              /* Independent Text Editor for Trainer / Participant / Contributor */
              <div className="p-5 space-y-4 max-h-[720px] overflow-y-auto">
                <div className="rounded-xl bg-[#F9E0DF]/55 border border-[#ECCACA] p-3 text-xs text-[#4B2328]">
                  <div className="font-extrabold text-brand">
                    {lang === 'ar' ? activeTypeConfig.label_ar : activeTypeConfig.label_en}
                  </div>
                  <p className="mt-1 text-[11px]">
                    {activePreviewType === 'participant'
                      ? lang === 'ar'
                        ? 'يمكنكِ تعديل النص الوصفي أسفل «اسم المشاركة» لجميع الشهادات مرة واحدة، أو تخصيص نص مستقل لكل ورشة أو تدريب.'
                        : 'Edit the global attendance paragraph for all workshops at once, or customize a distinct paragraph per workshop.'
                      : lang === 'ar'
                      ? 'تعديل هذه النصوص يؤثر على هذا النوع فقط دون المساس بالنوعين الآخرين.'
                      : 'Editing these texts updates ONLY this certificate type.'}
                  </p>
                </div>

                {/* Scope Selector for Participant Attendance: Global vs Per-Workshop */}
                {activePreviewType === 'participant' && (
                  <div className="rounded-xl bg-[#FDF6F6] border border-brand/25 p-3.5 space-y-2">
                    <label className="block text-xs font-extrabold text-brand">
                      {lang === 'ar'
                        ? 'نطاق التعديل (عام لجميع الورش أم مخصص لورشة محددة؟)'
                        : 'Text Scope (Global vs Specific Workshop)'}
                    </label>
                    <select
                      value={selectedWorkshopId}
                      onChange={(e) => setSelectedWorkshopId(e.target.value)}
                      className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3 py-2 text-xs font-bold text-[#2B171A]"
                    >
                      <option value="">
                        {lang === 'ar'
                          ? '🌐 النص العام الافتراضي (ينطبق على جميع الورش والشهادات)'
                          : 'Global Default Text (Applies to all workshops)'}
                      </option>
                      {workshops.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.custom_body_female_ar ? '★ ' : ''}
                          {lang === 'ar' ? `ورشة: ${w.title_ar}` : `Workshop: ${w.title_en || w.title_ar}`}
                          {w.date ? ` (${w.date})` : ''}
                        </option>
                      ))}
                    </select>
                    {selectedWorkshop && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-bold text-[#6B454B]">
                          {workshopBodyFemale.trim() || workshopBodyMale.trim()
                            ? lang === 'ar'
                              ? '✓ هذه الورشة تستخدم نصاً مخصصاً مستقلاً'
                              : 'Using custom workshop text'
                            : lang === 'ar'
                            ? 'تستخدم حالياً النص العام — اكتبي النص المخصص أدناه لتخصيصها'
                            : 'Currently inheriting global text — type below to customize'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setWorkshopBodyFemale(activeTypeConfig.body_female_ar);
                              setWorkshopBodyMale(activeTypeConfig.body_male_ar);
                            }}
                            className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                          >
                            {lang === 'ar' ? 'نسخ النص العام للتعديل' : 'Copy global text'}
                          </button>
                          {(workshopBodyFemale.trim() || workshopBodyMale.trim()) && (
                            <>
                              <span className="text-[#D4B6B8]">|</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setWorkshopBodyFemale('');
                                  setWorkshopBodyMale('');
                                }}
                                className="text-[11px] font-bold text-red-700 hover:underline cursor-pointer"
                              >
                                {lang === 'ar' ? 'إعادة للنص العام' : 'Reset to global'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!(activePreviewType === 'participant' && selectedWorkshop) && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#4B2328] mb-1">
                        {lang === 'ar' ? 'عنوان الشهادة' : 'Certificate Title'}
                      </label>
                      <input
                        dir="rtl"
                        value={activeTypeConfig.title_ar}
                        onChange={(e) => updateTypeField(activePreviewType, 'title_ar', e.target.value)}
                        className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm font-bold text-right"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#4B2328] mb-1">
                        {lang === 'ar' ? 'السطر التمهيدي قبل الاسم' : 'Intro Line'}
                      </label>
                      <input
                        dir="rtl"
                        value={activeTypeConfig.intro_ar}
                        onChange={(e) => updateTypeField(activePreviewType, 'intro_ar', e.target.value)}
                        className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm text-right"
                      />
                    </div>
                  </>
                )}

                {/* Clickable Smart Variable Insertion Pills */}
                <div className="rounded-xl bg-[#FDF6F6] border border-[#F0D6D5] p-3">
                  <div className="text-[11px] font-extrabold text-brand mb-1.5">
                    {lang === 'ar'
                      ? 'المتغيرات التلقائية (اضغطي على أي متغير لإدراجه مباشرة داخل النص):'
                      : 'Automatic Variables (click to insert into text):'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CERTIFICATE_BODY_VARIABLES.filter((v) =>
                      (v.types as readonly string[]).includes(activePreviewType)
                    ).map((v) => (
                      <button
                        key={v.token}
                        type="button"
                        onClick={() => insertVariableIntoBody(v.token, activePreviewType)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#ECCACA] hover:bg-[#F9E0DF] hover:border-brand text-[11px] font-bold text-brand cursor-pointer transition-colors"
                        title={v.token}
                      >
                        <span>+ {lang === 'ar' ? v.labelAr : v.labelEn}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Primary / Feminine Arabic Descriptive Paragraph */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-extrabold text-[#4B2328]">
                      {activePreviewType === 'participant' && selectedWorkshop
                        ? lang === 'ar'
                          ? `النص الوصفي لورشة «${selectedWorkshop.title_ar}» (أسفل اسم المشاركة — المؤنث / النص الرئيسي)`
                          : 'Workshop Attendance Body (Feminine / Primary)'
                        : lang === 'ar'
                        ? 'النص الوصفي أسفل الاسم — صيغة المؤنث (النص الرئيسي)'
                        : 'Certificate Body (Feminine Arabic)'}
                    </label>
                  </div>
                  <textarea
                    ref={femaleTextareaRef}
                    dir="rtl"
                    rows={4}
                    onFocus={() => setActiveBodyTarget('female')}
                    value={
                      activePreviewType === 'participant' && selectedWorkshop
                        ? workshopBodyFemale
                        : activeTypeConfig.body_female_ar
                    }
                    onChange={(e) => {
                      if (activePreviewType === 'participant' && selectedWorkshop) {
                        setWorkshopBodyFemale(e.target.value);
                      } else {
                        updateTypeField(activePreviewType, 'body_female_ar', e.target.value);
                      }
                    }}
                    placeholder={
                      activePreviewType === 'participant' && selectedWorkshop
                        ? activeTypeConfig.body_female_ar
                        : lang === 'ar'
                        ? 'اكتبي الفقرة الوصفية التي تظهر أسفل اسم المشاركة...'
                        : 'Write the descriptive paragraph...'
                    }
                    className="w-full rounded-xl border border-[#E7CBCB] focus:border-brand focus:outline-none px-3.5 py-2.5 text-sm leading-relaxed text-right"
                  />
                </div>

                {/* Masculine Arabic Descriptive Paragraph */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-bold text-[#4B2328]">
                      {lang === 'ar'
                        ? 'النص الوصفي — صيغة المذكر (اختياري، يأخذ نفس النص أعلاه إن تُرك فارغاً)'
                        : 'Certificate Body (Masculine Arabic — Optional)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (activePreviewType === 'participant' && selectedWorkshop) {
                          setWorkshopBodyMale(workshopBodyFemale);
                        } else {
                          updateTypeField(
                            activePreviewType,
                            'body_male_ar',
                            activeTypeConfig.body_female_ar
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'نسخ نفس النص' : 'Copy same text'}</span>
                    </button>
                  </div>
                  <textarea
                    ref={maleTextareaRef}
                    dir="rtl"
                    rows={3}
                    onFocus={() => setActiveBodyTarget('male')}
                    value={
                      activePreviewType === 'participant' && selectedWorkshop
                        ? workshopBodyMale
                        : activeTypeConfig.body_male_ar
                    }
                    onChange={(e) => {
                      if (activePreviewType === 'participant' && selectedWorkshop) {
                        setWorkshopBodyMale(e.target.value);
                      } else {
                        updateTypeField(activePreviewType, 'body_male_ar', e.target.value);
                      }
                    }}
                    placeholder={
                      lang === 'ar'
                        ? 'اتركيه فارغاً لاستخدام نفس النص الرئيسي أعلاه تلقائياً...'
                        : 'Leave empty to reuse the primary paragraph above...'
                    }
                    className="w-full rounded-xl border border-[#E7CBCB] focus:border-brand focus:outline-none px-3.5 py-2.5 text-sm leading-relaxed text-right"
                  />
                </div>

                {!(activePreviewType === 'participant' && selectedWorkshop) &&
                  (activePreviewType !== 'contributor' ? (
                    <label className="flex items-center justify-between rounded-xl border border-[#F0D6D5] p-3 cursor-pointer">
                      <span className="text-xs font-bold text-[#2B171A]">
                        {lang === 'ar' ? 'إظهار عدد الساعات التدريبية في الشهادة' : 'Show Training Hours'}
                      </span>
                      <input
                        type="checkbox"
                        checked={activeTypeConfig.show_hours === 1}
                        onChange={(e) =>
                          updateTypeField(activePreviewType, 'show_hours', e.target.checked ? 1 : 0)
                        }
                        className="w-4 h-4 accent-[#722731]"
                      />
                    </label>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-[#F0D6D5] p-3.5 bg-[#FDF9F9]">
                      <div className="text-xs font-extrabold text-brand">
                        {lang === 'ar'
                          ? 'تجربة معاينة دور المساهمة (لا تُعرض ساعات التدريب هنا)'
                          : 'Preview Contributor Role (Training hours are never mixed here)'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CONTRIBUTOR_ROLES.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setPreviewRole(r.female)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                              previewRole === r.female
                                ? 'bg-brand text-white'
                                : 'bg-white border border-[#ECCACA] text-[#5A353A]'
                            }`}
                          >
                            {r.female}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs pt-1">
                        <span className="font-bold text-[#4B2328]">
                          {lang === 'ar'
                            ? 'ساعات مساهمة فعلية للتجربة (0 = مخفية):'
                            : 'Test contribution hours (0 = hidden):'}
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={previewContribHours}
                          onChange={(e) => setPreviewContribHours(Number(e.target.value) || 0)}
                          className="w-20 rounded-lg border border-[#E7CBCB] px-2 py-1 text-center font-bold"
                        />
                      </div>
                    </div>
                  ))}

                {isAdmin && (
                  <div className="pt-2 border-t border-[#F5E1E0] flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSaveType(activePreviewType)}
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {saving
                          ? t('loading')
                          : activePreviewType === 'participant' && selectedWorkshop
                          ? lang === 'ar'
                            ? 'حفظ نص هذه الورشة'
                            : 'Save Workshop Text'
                          : lang === 'ar'
                          ? 'حفظ نص الشهادة وتطبيقه'
                          : 'Save Certificate Text'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Preview Stage */}
          <div className="xl:col-span-7 bg-white rounded-2xl p-4 sm:p-5 border border-[#F0D6D5] shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-brand">{t('livePreview')}</span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F9E0DF] text-brand">
                  A4 Landscape
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {section === 'master' && (
                  <div className="inline-flex rounded-xl bg-[#FDF6F6] border border-[#ECCACA] p-1 text-xs font-bold">
                    {(
                      [
                        { id: 'trainer', ar: 'مدربة' },
                        { id: 'participant', ar: 'مشاركة' },
                        { id: 'contributor', ar: 'مساهمة' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMasterPreviewType(opt.id)}
                        className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                          masterPreviewType === opt.id ? 'bg-brand text-white' : 'text-[#5A353A]'
                        }`}
                      >
                        {opt.ar}
                      </button>
                    ))}
                  </div>
                )}

                <div className="inline-flex rounded-xl bg-[#FDF6F6] border border-[#ECCACA] p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setPreviewGender('female')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      previewGender === 'female' ? 'bg-brand text-white' : 'text-[#5A353A]'
                    }`}
                  >
                    {lang === 'ar' ? 'مؤنث' : 'Female'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewGender('male')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      previewGender === 'male' ? 'bg-brand text-white' : 'text-[#5A353A]'
                    }`}
                  >
                    {lang === 'ar' ? 'مذكر' : 'Male'}
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-[#F6EDED] rounded-2xl p-3 sm:p-5">
              <CertificatePreview
                master={master}
                typeConfig={activeTypeConfig}
                data={sampleData}
              />
            </div>

            {/* Quick mini preview strip showing that Master updates all 3 */}
            {section === 'master' && trainerCfg && participantCfg && contributorCfg && (
              <div className="pt-2 border-t border-[#F5E1E0]">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold text-[#6B454B] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-brand" />
                    {lang === 'ar'
                      ? 'انعكاس التصميم الموحد مباشرة على الأنواع الثلاثة:'
                      : 'Live reflection across all 3 certificate types:'}
                  </span>
                  <button
                    onClick={() => setSection('compare')}
                    className="text-xs font-extrabold text-brand hover:underline cursor-pointer"
                  >
                    {lang === 'ar' ? 'فتح المقارنة الكاملة ←' : 'Full comparison →'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {(
                    [
                      { type: 'trainer' as const, cfg: trainerCfg, title: 'شهادة شكر وتقدير للمدربين' },
                      { type: 'participant' as const, cfg: participantCfg, title: 'شهادة حضور للمشاركين' },
                      { type: 'contributor' as const, cfg: contributorCfg, title: 'شهادة شكر وتقدير للمساهمين' },
                    ] as const
                  ).map((mini) => (
                    <button
                      key={mini.type}
                      type="button"
                      onClick={() => setMasterPreviewType(mini.type)}
                      className={`text-start rounded-xl border p-1.5 transition-all cursor-pointer ${
                        masterPreviewType === mini.type
                          ? 'border-brand ring-2 ring-brand/20 bg-[#FDF6F6]'
                          : 'border-[#F0D6D5] bg-white hover:border-brand/50'
                      }`}
                    >
                      <CertificatePreview
                        master={master}
                        typeConfig={mini.cfg}
                        data={buildSampleData(mini.type, 'female')}
                      />
                      <div className="text-[11px] font-bold text-[#4B2328] text-center mt-1.5 truncate">
                        {mini.title}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
