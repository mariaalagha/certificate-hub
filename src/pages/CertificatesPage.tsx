import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertOctagon,
  Award,
  Ban,
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  Plus,
  RefreshCw,
  Search,
  Square,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, downloadBlob } from '../lib/api';
import { CertificatePreview } from '../components/CertificatePreview';
import {
  CERTIFICATE_BODY_VARIABLES,
  CERTIFICATE_TYPE_LABELS,
  CONTRIBUTOR_ROLES,
  type Certificate,
  type CertificateRenderData,
  type CertificateType,
  type CertificateTypeConfig,
  type MasterTemplate,
  type Participant,
  type RecipientGender,
  type Workshop,
} from '../../shared/types';

type EligibleParticipant = Participant & {
  has_active_cert_for_workshop?: number;
  is_assigned_to_workshop?: number;
};

export const CertificatesPage: React.FC = () => {
  const { lang, t, activeOrg, user, notify } = useApp();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();

  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [master, setMaster] = useState<MasterTemplate | null>(null);
  const [typeConfigs, setTypeConfigs] = useState<CertificateTypeConfig[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | CertificateType>('all');
  const [workshopFilter, setWorkshopFilter] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [zipBusy, setZipBusy] = useState(false);
  const [pdfBusyId, setPdfBusyId] = useState<number | null>(null);

  // Preview Modal
  const [previewModal, setPreviewModal] = useState<{
    certificate: Certificate;
    master: MasterTemplate;
    typeConfig: CertificateTypeConfig;
    renderData: CertificateRenderData;
  } | null>(null);

  // Revoke Modal
  const [revokeTarget, setRevokeTarget] = useState<Certificate | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeBusy, setRevokeBusy] = useState(false);

  // Smart Issue Modal (Single & Batch + Replacement)
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueCertType, setIssueCertType] = useState<CertificateType>('participant');
  const [issueWorkshopId, setIssueWorkshopId] = useState<string>('');
  const [issueActivityTitle, setIssueActivityTitle] = useState<string>('');
  const [issueActivityDate, setIssueActivityDate] = useState<string>('');
  const [issueRoleTitle, setIssueRoleTitle] = useState<string>('مصممة');
  const [issueContribHours, setIssueContribHours] = useState<number>(0);
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [issueReplacesId, setIssueReplacesId] = useState<number | null>(null);
  const [issueParticipants, setIssueParticipants] = useState<EligibleParticipant[]>([]);
  const [issueSelectedPIds, setIssueSelectedPIds] = useState<number[]>([]);
  const [genderOverrides, setGenderOverrides] = useState<Record<number, RecipientGender>>({});
  const [issueSearch, setIssueSearch] = useState('');
  const [issueBusy, setIssueBusy] = useState(false);
  const [workshopManuallyChosen, setWorkshopManuallyChosen] = useState(false);
  const [issueCustomBody, setIssueCustomBody] = useState('');
  const [issueBodyEdited, setIssueBodyEdited] = useState(false);
  const [saveBodyToWorkshop, setSaveBodyToWorkshop] = useState(true);
  const issueBodyRef = useRef<HTMLTextAreaElement | null>(null);

  const loadList = useCallback(async () => {
    if (!activeOrg) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ organizationId: String(activeOrg.id) });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (typeFilter !== 'all') params.set('certType', typeFilter);
      if (workshopFilter) params.set('workshopId', workshopFilter);
      if (search.trim()) params.set('search', search.trim());

      const [cRes, wRes, mRes] = await Promise.all([
        apiFetch<{ certificates: Certificate[] }>(`/api/certificates?${params.toString()}`),
        apiFetch<{ workshops: Workshop[] }>(`/api/workshops?organizationId=${activeOrg.id}`),
        apiFetch<{ master: MasterTemplate; types: CertificateTypeConfig[] }>(
          `/api/templates/master?organizationId=${activeOrg.id}`
        ),
      ]);
      setCertificates(cRes.certificates);
      setWorkshops(wRes.workshops);
      setMaster(mRes.master);
      setTypeConfigs(mRes.types);
      setSelectedIds([]);
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, statusFilter, typeFilter, workshopFilter, search, lang, notify]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Open Issue Modal via query params
  useEffect(() => {
    if (searchParams.get('issue') === '1' && !loading) {
      const qWorkshop = searchParams.get('workshopId');
      const qParticipants = searchParams.get('participants');
      const qType = searchParams.get('certType') as CertificateType | null;

      const explicitW = qWorkshop
        ? workshops.find((x) => String(x.id) === qWorkshop)
        : undefined;
      const w = explicitW || workshops[0];
      const nextType: CertificateType =
        qType && ['trainer', 'participant', 'contributor'].includes(qType)
          ? qType
          : 'participant';

      setIssueWorkshopId(w ? String(w.id) : '');
      setIssueActivityTitle(
        nextType === 'contributor'
          ? activeOrg?.name_ar || w?.title_ar || ''
          : w?.title_ar || ''
      );
      setIssueActivityDate(w?.date || new Date().toISOString().slice(0, 10));
      setIssueCertType(nextType);
      setWorkshopManuallyChosen(Boolean(explicitW));
      setIssueReplacesId(null);

      if (qParticipants) {
        const parsedIds = qParticipants
          .split(',')
          .map((n) => Number(n))
          .filter((n) => n > 0);
        setIssueSelectedPIds(parsedIds);
      } else {
        setIssueSelectedPIds([]);
      }
      setIssueOpen(true);

      searchParams.delete('issue');
      searchParams.delete('workshopId');
      searchParams.delete('participants');
      searchParams.delete('certType');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, workshops, loading, activeOrg]);

  // Load eligibility strictly per (workshopId, certType)
  useEffect(() => {
    if (!issueOpen || !activeOrg) return;
    const params = new URLSearchParams({
      organizationId: String(activeOrg.id),
      certType: issueCertType,
    });
    if (issueWorkshopId) params.set('workshopId', issueWorkshopId);

    apiFetch<{ participants: EligibleParticipant[] }>(`/api/participants?${params.toString()}`)
      .then((res) => {
        setIssueParticipants(res.participants);

        // Auto-detect assigned workshop from pre-selected participants if not manually locked
        if (!workshopManuallyChosen && issueSelectedPIds.length > 0) {
          const selectedPeople = res.participants.filter((p) =>
            issueSelectedPIds.includes(p.id)
          );
          const assignedIds = Array.from(
            new Set(
              selectedPeople
                .map((p) => p.assigned_workshop_id)
                .filter((id): id is number => typeof id === 'number' && id > 0)
            )
          );
          if (assignedIds.length > 0 && String(assignedIds[0]) !== issueWorkshopId) {
            const matchedW = workshops.find((w) => w.id === assignedIds[0]);
            if (matchedW) {
              setWorkshopManuallyChosen(true);
              setIssueWorkshopId(String(matchedW.id));
              setIssueActivityTitle(
                issueCertType === 'contributor'
                  ? activeOrg.name_ar || matchedW.title_ar
                  : matchedW.title_ar
              );
              setIssueActivityDate(matchedW.date || new Date().toISOString().slice(0, 10));
              return;
            }
          }
        }

        setIssueSelectedPIds((prev) =>
          prev.filter(
            (id) =>
              !res.participants.some(
                (p) => p.id === id && (p.has_active_cert_for_workshop ?? 0) > 0
              )
          )
        );
      })
      .catch(() => {});
  }, [
    issueOpen,
    activeOrg,
    issueWorkshopId,
    issueCertType,
    workshopManuallyChosen,
    workshops,
  ]);

  const openIssueModal = (prefill?: {
    certType?: CertificateType;
    workshopId?: number;
    participantId?: number;
    roleTitle?: string;
    replacesId?: number;
  }) => {
    const explicitW = prefill?.workshopId
      ? workshops.find((x) => x.id === prefill.workshopId)
      : undefined;
    const w = explicitW || workshops[0];
    setIssueCertType(prefill?.certType || 'participant');
    setIssueWorkshopId(w ? String(w.id) : '');
    setIssueActivityTitle(
      prefill?.certType === 'contributor'
        ? activeOrg?.name_ar || 'مبادرة قلب المجتمع'
        : w?.title_ar || ''
    );
    setIssueActivityDate(w?.date || new Date().toISOString().slice(0, 10));
    setIssueRoleTitle(prefill?.roleTitle || 'مصممة');
    setIssueContribHours(0);
    setIssueReplacesId(prefill?.replacesId || null);
    setIssueSelectedPIds(prefill?.participantId ? [prefill.participantId] : []);
    setWorkshopManuallyChosen(Boolean(explicitW));
    setIssueBodyEdited(false);
    setSaveBodyToWorkshop(true);
    setGenderOverrides({});
    setIssueSearch('');
    setIssueOpen(true);
  };

  // Keep attendance descriptive paragraph synced with selected workshop / template default
  useEffect(() => {
    if (!issueOpen) return;
    if (issueCertType !== 'participant') {
      setIssueCustomBody('');
      setIssueBodyEdited(false);
      return;
    }
    const w = workshops.find((x) => String(x.id) === issueWorkshopId);
    const participantCfg = typeConfigs.find((tc) => tc.cert_type === 'participant');
    const initialBody =
      (w?.custom_body_female_ar && w.custom_body_female_ar.trim()) ||
      participantCfg?.body_female_ar ||
      '';
    setIssueCustomBody(initialBody);
    setIssueBodyEdited(false);
  }, [issueOpen, issueWorkshopId, issueCertType, workshops, typeConfigs]);

  const insertIssueBodyVariable = (token: string) => {
    const el = issueBodyRef.current;
    const val = issueCustomBody;
    const start = el?.selectionStart ?? val.length;
    const end = el?.selectionEnd ?? val.length;
    const lead = start > 0 && !/\s$/.test(val.slice(0, start)) ? ' ' : '';
    const trail = end < val.length && !/^\s/.test(val.slice(end)) ? ' ' : '';
    const next = val.slice(0, start) + lead + token + trail + val.slice(end);
    setIssueCustomBody(next);
    setIssueBodyEdited(true);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + lead.length + token.length + trail.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const handleCertTypeSwitch = (nextType: CertificateType) => {
    setIssueCertType(nextType);
    const chosenW = workshops.find((w) => String(w.id) === issueWorkshopId);
    if (nextType === 'contributor') {
      setIssueActivityTitle(activeOrg?.name_ar || 'مبادرة قلب المجتمع');
    } else if (chosenW) {
      setIssueActivityTitle(chosenW.title_ar);
    }
  };

  const handleIssueSubmit = async () => {
    if (!activeOrg || !issueWorkshopId || issueSelectedPIds.length === 0) {
      notify(
        lang === 'ar'
          ? 'يرجى تحديد نوع الشهادة والنشاط ومستفيد واحد على الأقل'
          : 'Please select certificate type, activity, and at least one recipient',
        'error'
      );
      return;
    }

    setIssueBusy(true);
    try {
      const recipients = issueSelectedPIds.map((pid) => {
        const person = issueParticipants.find((p) => p.id === pid);
        const gender = genderOverrides[pid] || person?.gender || 'female';
        return {
          participant_id: pid,
          gender,
          role_title:
            issueCertType === 'contributor'
              ? issueRoleTitle.trim() || person?.default_contributor_role || 'عضو فريق العمل'
              : undefined,
          contribution_hours: issueCertType === 'contributor' ? issueContribHours : 0,
        };
      });

      const res = await apiFetch<{
        issuedCount: number;
        skippedCount: number;
      }>('/api/certificates/issue', {
        method: 'POST',
        body: JSON.stringify({
          organization_id: activeOrg.id,
          workshop_id: Number(issueWorkshopId),
          cert_type: issueCertType,
          recipients,
          role_title: issueCertType === 'contributor' ? issueRoleTitle.trim() : '',
          activity_title_ar: issueActivityTitle.trim(),
          activity_date: issueActivityDate,
          contribution_hours: issueCertType === 'contributor' ? issueContribHours : 0,
          replaces_certificate_id: issueReplacesId,
          issued_at: issueDate,
          custom_body_ar:
            issueCertType === 'participant' && issueBodyEdited
              ? issueCustomBody.trim()
              : '',
          save_body_to_workshop:
            issueCertType === 'participant' && issueBodyEdited && isAdmin && saveBodyToWorkshop,
        }),
      });

      notify(
        lang === 'ar'
          ? `تم إصدار ${res.issuedCount} شهادة بنجاح${
              res.skippedCount > 0 ? ` (تم منع ${res.skippedCount} مكرر)` : ''
            }`
          : `Issued ${res.issuedCount} certificate(s) successfully${
              res.skippedCount > 0 ? ` (${res.skippedCount} duplicates blocked)` : ''
            }`
      );
      setIssueOpen(false);
      await loadList();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Issuance failed', 'error');
    } finally {
      setIssueBusy(false);
    }
  };

  const handleOpenPreview = async (certId: number) => {
    try {
      const data = await apiFetch<{
        certificate: Certificate;
        master: MasterTemplate;
        typeConfig: CertificateTypeConfig;
        renderData: CertificateRenderData;
      }>(`/api/certificates/${certId}`);
      setPreviewModal(data);
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Preview error', 'error');
    }
  };

  const handleDownloadPdf = async (cert: Certificate) => {
    setPdfBusyId(cert.id);
    try {
      await downloadBlob(`/api/certificates/${cert.id}/pdf`, `${cert.certificate_code}.pdf`);
      notify(
        lang === 'ar'
          ? `تم تنزيل الشهادة ${cert.certificate_code}.pdf`
          : `Downloaded ${cert.certificate_code}.pdf`
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'PDF error', 'error');
    } finally {
      setPdfBusyId(null);
    }
  };

  const handleDownloadSelectedZip = async () => {
    if (selectedIds.length === 0) return;
    setZipBusy(true);
    try {
      await downloadBlob('/api/certificates/batch-zip', 'CertificateHub-Batch.zip', {
        method: 'POST',
        body: JSON.stringify({ certificate_ids: selectedIds }),
      });
      notify(
        lang === 'ar'
          ? `تم تنزيل ملف ZIP يضم ${selectedIds.length} شهادة`
          : `Downloaded ZIP archive with ${selectedIds.length} certificates`
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'ZIP error', 'error');
    } finally {
      setZipBusy(false);
    }
  };

  const handleConfirmRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setRevokeBusy(true);
    try {
      await apiFetch(`/api/certificates/${revokeTarget.id}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: revokeReason }),
      });
      notify(
        lang === 'ar'
          ? `تم إلغاء الشهادة ${revokeTarget.certificate_code} مع توثيق السبب`
          : `Certificate ${revokeTarget.certificate_code} revoked and audited`
      );
      setRevokeTarget(null);
      setRevokeReason('');
      await loadList();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Revocation failed', 'error');
    } finally {
      setRevokeBusy(false);
    }
  };

  const copyVerifyLink = async (code: string) => {
    const url = `${window.location.origin}/verify/${code}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    notify(t('copied'));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === certificates.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(certificates.map((c) => c.id));
    }
  };

  const toggleOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const filteredIssueParticipants = useMemo(() => {
    const q = issueSearch.trim().toLowerCase();
    const list = !q
      ? issueParticipants
      : issueParticipants.filter(
          (p) =>
            p.full_name_ar.toLowerCase().includes(q) ||
            p.full_name_en.toLowerCase().includes(q) ||
            p.email.toLowerCase().includes(q) ||
            (p.default_contributor_role || '').toLowerCase().includes(q) ||
            (p.assigned_workshop_title_ar || '').toLowerCase().includes(q)
        );
    return [...list].sort(
      (a, b) => (b.is_assigned_to_workshop ?? 0) - (a.is_assigned_to_workshop ?? 0)
    );
  }, [issueParticipants, issueSearch]);

  const assignedEligibleIds = useMemo(
    () =>
      issueParticipants
        .filter(
          (p) =>
            (p.is_assigned_to_workshop ?? 0) === 1 &&
            (p.has_active_cert_for_workshop ?? 0) === 0
        )
        .map((p) => p.id),
    [issueParticipants]
  );

  const activeIssueTypeConfig = typeConfigs.find((tc) => tc.cert_type === issueCertType);
  const previewWorkshopForIssue = workshops.find((x) => String(x.id) === issueWorkshopId);
  const firstSelectedPerson = issueParticipants.find((p) => p.id === issueSelectedPIds[0]);
  const previewGender: RecipientGender = firstSelectedPerson
    ? genderOverrides[firstSelectedPerson.id] || firstSelectedPerson.gender || 'female'
    : 'female';

  const issueLiveRenderData: CertificateRenderData | null =
    master && activeIssueTypeConfig
      ? {
          certificateCode: `${activeOrg?.code_prefix || 'HOC'}-${new Date().getFullYear()}-PREVIEW`,
          certType: issueCertType,
          recipientGender: previewGender,
          participantNameAr:
            firstSelectedPerson?.full_name_ar ||
            (issueCertType === 'trainer'
              ? 'اسم المدرب / المدربة'
              : issueCertType === 'contributor'
              ? 'اسم المساهم / المساهمة'
              : 'اسم المشارك / المشاركة'),
          participantNameEn: firstSelectedPerson?.full_name_en || '',
          workshopTitleAr:
            issueActivityTitle || previewWorkshopForIssue?.title_ar || 'اسم الورشة أو النشاط',
          workshopTitleEn: previewWorkshopForIssue?.title_en || '',
          roleTitle:
            issueCertType === 'contributor'
              ? issueRoleTitle || firstSelectedPerson?.default_contributor_role || 'مصممة'
              : '',
          trainerNameAr: previewWorkshopForIssue?.trainer_name_ar || '',
          trainerNameEn: previewWorkshopForIssue?.trainer_name_en || '',
          workshopDate: issueActivityDate || previewWorkshopForIssue?.date || issueDate,
          hours: issueCertType === 'contributor' ? 0 : previewWorkshopForIssue?.hours || 0,
          contributionHours: issueCertType === 'contributor' ? issueContribHours : 0,
          issuedAt: issueDate,
          verifyUrl: `${window.location.origin}/verify/PREVIEW`,
          orgNameAr: activeOrg?.name_ar || 'مبادرة قلب المجتمع',
          orgNameEn: activeOrg?.name_en || 'Heart of the Community Initiative',
          orgLogoUrl: activeOrg?.logo_url || '',
          orgSignatureUrl: activeOrg?.signature_url || '',
          customBodyAr:
            issueCertType === 'participant'
              ? issueBodyEdited
                ? issueCustomBody
                : previewGender === 'male'
                ? previewWorkshopForIssue?.custom_body_male_ar?.trim() ||
                  previewWorkshopForIssue?.custom_body_female_ar?.trim() ||
                  ''
                : previewWorkshopForIssue?.custom_body_female_ar?.trim() ||
                  previewWorkshopForIssue?.custom_body_male_ar?.trim() ||
                  ''
              : '',
        }
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#2B171A]">{t('navCertificates')}</h1>
          <p className="text-sm text-[#7D5A5F] mt-1">
            {lang === 'ar'
              ? 'إصدار ذكي للأنواع الثلاثة (مدرب، مشارك، مساهم) من التصميم الموحد، مع منع التكرار وتنزيل PDF وZIP والإلغاء وإصدار البدائل'
              : 'Smart issuance for Trainers, Participants, and Contributors using the Unified Master Template'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {selectedIds.length > 0 && (
            <button
              onClick={handleDownloadSelectedZip}
              disabled={zipBusy}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F9E0DF] hover:bg-[#F2CECC] text-brand text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              <FileArchive className="w-4 h-4" />
              <span>
                {zipBusy ? t('loading') : `${t('downloadSelectedZip')} (${selectedIds.length})`}
              </span>
            </button>
          )}
          <button
            onClick={() => openIssueModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('issueCertificates')}</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search')}
              className="w-full rounded-xl bg-white border border-[#ECCACA] ps-10 pe-4 py-2 text-sm focus:border-brand focus:outline-none"
            />
          </div>

          {/* Type Filter */}
          <div className="inline-flex rounded-xl bg-white border border-[#ECCACA] p-1 text-xs font-bold">
            {(
              [
                { id: 'all', ar: 'كل الأنواع', en: 'All Types' },
                { id: 'trainer', ar: 'مدربون', en: 'Trainers' },
                { id: 'participant', ar: 'مشاركون', en: 'Participants' },
                { id: 'contributor', ar: 'مساهمون', en: 'Contributors' },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                onClick={() => setTypeFilter(tf.id)}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  typeFilter === tf.id ? 'bg-brand text-white' : 'text-[#5A353A] hover:bg-[#FDF6F6]'
                }`}
              >
                {lang === 'ar' ? tf.ar : tf.en}
              </button>
            ))}
          </div>

          <select
            value={workshopFilter}
            onChange={(e) => setWorkshopFilter(e.target.value)}
            className="rounded-xl bg-white border border-[#ECCACA] px-3 py-2 text-xs font-bold text-[#4B2328]"
          >
            <option value="">
              {t('all')} — {t('navWorkshops')}
            </option>
            {workshops.map((w) => (
              <option key={w.id} value={w.id}>
                {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl bg-white border border-[#ECCACA] p-1 text-xs font-bold">
            {(['all', 'active', 'revoked'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  statusFilter === st ? 'bg-brand text-white' : 'text-[#5A353A] hover:bg-[#FDF6F6]'
                }`}
              >
                {t(st)}
              </button>
            ))}
          </div>
        </div>

        {isAdmin && (
          <button
            onClick={() =>
              activeOrg &&
              downloadBlob(
                `/api/exports/certificates?format=xlsx&organizationId=${activeOrg.id}`,
                'certificates.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#ECCACA] hover:bg-[#FDF6F6] text-xs font-bold text-[#4B2328] cursor-pointer self-start xl:self-auto"
          >
            <FileSpreadsheet className="w-4 h-4 text-brand" />
            <span>{t('exportExcel')}</span>
          </button>
        )}
      </div>

      {/* Certificates Table */}
      <div className="bg-white rounded-2xl border border-[#F0D6D5] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FDF6F6] border-b border-[#F0D6D5] text-xs text-[#6B454B]">
                <th className="py-3.5 px-4 w-10">
                  <button onClick={toggleSelectAll} className="text-brand cursor-pointer">
                    {certificates.length > 0 && selectedIds.length === certificates.length ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="py-3.5 px-3 text-start font-extrabold">{t('certificateCode')}</th>
                <th className="py-3.5 px-3 text-start font-extrabold">
                  {lang === 'ar' ? 'نوع الشهادة' : 'Type'}
                </th>
                <th className="py-3.5 px-3 text-start font-extrabold">
                  {lang === 'ar' ? 'المستفيد' : 'Recipient'}
                </th>
                <th className="py-3.5 px-3 text-start font-extrabold">
                  {lang === 'ar' ? 'الورشة / النشاط' : 'Activity'}
                </th>
                <th className="py-3.5 px-3 text-start font-extrabold">{t('status')}</th>
                <th className="py-3.5 px-4 text-end font-extrabold">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF0F0]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-brand font-bold">
                    {t('loading')}
                  </td>
                </tr>
              ) : certificates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#8A676C]">
                    {t('noData')}
                  </td>
                </tr>
              ) : (
                certificates.map((c) => {
                  const checked = selectedIds.includes(c.id);
                  const ct: CertificateType = c.cert_type || 'participant';
                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-[#FDF9F9] ${checked ? 'bg-[#F9E0DF]/25' : ''}`}
                    >
                      <td className="py-3.5 px-4">
                        <button onClick={() => toggleOne(c.id)} className="text-brand cursor-pointer">
                          {checked ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4 text-[#B89296]" />
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-mono text-xs font-extrabold text-brand" dir="ltr">
                          {c.certificate_code}
                        </div>
                        <div className="text-[11px] text-[#8A676C]">{c.issued_at.slice(0, 10)}</div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            ct === 'trainer'
                              ? 'bg-brand text-white'
                              : ct === 'contributor'
                              ? 'bg-[#F9E0DF] text-brand border border-brand/30'
                              : 'bg-[#FDF6F6] text-[#5A353A] border border-[#ECCACA]'
                          }`}
                        >
                          {lang === 'ar'
                            ? CERTIFICATE_TYPE_LABELS[ct].shortAr
                            : CERTIFICATE_TYPE_LABELS[ct].shortEn}
                        </span>
                        {ct === 'contributor' && c.role_title && (
                          <div className="text-[11px] font-bold text-brand mt-0.5">
                            {c.role_title}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-bold text-[#2B171A]">{c.participant_name_ar}</div>
                        {c.participant_name_en && (
                          <div className="text-xs text-[#8A676C]" dir="ltr">
                            {c.participant_name_en}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 max-w-[230px]">
                        <div className="font-semibold text-[#4B2328] truncate">
                          {c.activity_title_ar || c.workshop_title_ar}
                        </div>
                        <div className="text-[11px] text-[#8A676C]">
                          {c.activity_date || c.workshop_date}
                          {ct !== 'contributor' && (c.workshop_hours ?? 0) > 0
                            ? ` • ${c.workshop_hours} ${t('hoursUnit')}`
                            : ct === 'contributor' && (c.contribution_hours ?? 0) > 0
                            ? ` • ${c.contribution_hours} ${lang === 'ar' ? 'ساعة مساهمة' : 'contrib hrs'}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        {c.status === 'active' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F9E0DF]/80 border border-brand/25 text-brand text-xs font-bold">
                            {t('active')}
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                              {t('revoked')}
                            </span>
                            {c.revocation_reason && (
                              <div className="text-[11px] text-red-700/85 mt-1 max-w-[160px] truncate">
                                {c.revocation_reason}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-end">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleOpenPreview(c.id)}
                            title={t('preview')}
                            className="p-1.5 rounded-lg text-[#5A353A] hover:bg-[#F9E0DF]/70 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDownloadPdf(c)}
                            disabled={pdfBusyId === c.id}
                            title={t('downloadPdf')}
                            className="p-1.5 rounded-lg text-brand hover:bg-[#F9E0DF] cursor-pointer disabled:opacity-40"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => copyVerifyLink(c.certificate_code)}
                            title={t('copyLink')}
                            className="p-1.5 rounded-lg text-[#5A353A] hover:bg-[#F9E0DF]/70 cursor-pointer"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <Link
                            to={`/verify/${c.certificate_code}`}
                            title={t('navPublicVerify')}
                            className="p-1.5 rounded-lg text-[#5A353A] hover:bg-[#F9E0DF]/70"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </Link>
                          {c.status === 'active' ? (
                            isAdmin && (
                              <button
                                onClick={() => {
                                  setRevokeTarget(c);
                                  setRevokeReason('');
                                }}
                                title={t('revokeCertificate')}
                                className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )
                          ) : (
                            <button
                              onClick={() =>
                                openIssueModal({
                                  certType: ct,
                                  workshopId: c.workshop_id,
                                  participantId: c.participant_id,
                                  roleTitle: c.role_title,
                                  replacesId: c.id,
                                })
                              }
                              title={lang === 'ar' ? 'إصدار شهادة بديلة' : 'Issue Replacement'}
                              className="p-1.5 rounded-lg text-brand bg-[#F9E0DF]/70 hover:bg-[#F9E0DF] cursor-pointer"
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ======================== SMART ISSUE SINGLE / BATCH MODAL ======================== */}
      {issueOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#F0D6D5] overflow-hidden">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-brand" />
                <div>
                  <h2 className="text-lg font-extrabold text-[#2B171A]">
                    {issueReplacesId
                      ? lang === 'ar'
                        ? 'إصدار شهادة بديلة'
                        : 'Issue Replacement Certificate'
                      : t('issueCertificates')}
                  </h2>
                  <p className="text-xs text-[#7D5A5F]">
                    {lang === 'ar'
                      ? 'اختر نوع المستفيد ليختار النظام تلقائياً العنوان والنص المناسبين من التصميم الرئيسي الموحد'
                      : 'Choose recipient type to automatically apply the right title & text from the Master Template'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIssueOpen(false)}
                className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
              {/* Left: Smart Selection Controls */}
              <div className="lg:col-span-6 space-y-4">
                {/* Step 1: Choose Recipient / Certificate Type */}
                <div>
                  <label className="block text-xs font-extrabold text-[#4B2328] mb-2">
                    {lang === 'ar' ? '1. حدد نوع المستفيد والشهادة *' : '1. Select Beneficiary Type *'}
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          id: 'trainer' as const,
                          titleAr: 'مدرب / مدربة',
                          subAr: 'شهادة شكر وتقدير',
                          icon: Award,
                        },
                        {
                          id: 'participant' as const,
                          titleAr: 'مشارك / مشاركة',
                          subAr: 'شهادة حضور',
                          icon: UserCheck,
                        },
                        {
                          id: 'contributor' as const,
                          titleAr: 'مساهم / فريق العمل',
                          subAr: 'شهادة شكر وتقدير',
                          icon: HeartHandshake,
                        },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = issueCertType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleCertTypeSwitch(opt.id)}
                          className={`rounded-2xl border-2 p-3 text-start transition-all cursor-pointer ${
                            active
                              ? 'border-brand bg-brand text-white shadow-sm'
                              : 'border-[#F0D6D5] bg-[#FDF9F9] hover:border-brand/50 text-[#2B171A]'
                          }`}
                        >
                          <Icon className={`w-4.5 h-4.5 mb-1.5 ${active ? 'text-[#F9E0DF]' : 'text-brand'}`} />
                          <div className="text-xs font-extrabold leading-tight">{opt.titleAr}</div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              active ? 'text-[#F9E0DF]' : 'text-[#7D5A5F]'
                            }`}
                          >
                            {opt.subAr}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Activity / Workshop & Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#4B2328] mb-1">
                      {lang === 'ar' ? '2. الورشة أو النشاط المرتبط *' : '2. Linked Workshop / Activity *'}
                    </label>
                    <select
                      value={issueWorkshopId}
                      onChange={(e) => {
                        const wId = e.target.value;
                        setWorkshopManuallyChosen(true);
                        setIssueWorkshopId(wId);
                        const w = workshops.find((x) => String(x.id) === wId);
                        if (w) {
                          setIssueActivityTitle(
                            issueCertType === 'contributor' ? activeOrg?.name_ar || w.title_ar : w.title_ar
                          );
                          setIssueActivityDate(w.date);
                        }
                      }}
                      className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs font-bold"
                    >
                      {workshops.length === 0 ? (
                        <option value="">
                          {lang === 'ar' ? '— أضف ورشة أولاً من قسم الورش —' : '— Add a workshop first —'}
                        </option>
                      ) : (
                        workshops.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.title_ar} {w.hours > 0 ? `(${w.hours}h)` : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#4B2328] mb-1">
                      {lang === 'ar' ? 'تاريخ النشاط / المساهمة' : 'Activity Date'}
                    </label>
                    <input
                      type="date"
                      value={issueActivityDate}
                      onChange={(e) => setIssueActivityDate(e.target.value)}
                      className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {lang === 'ar'
                      ? 'اسم الورشة أو النشاط كما سيظهر في الشهادة (قابل للتعديل قبل التأكيد)'
                      : 'Displayed Activity Name (Editable)'}
                  </label>
                  <input
                    value={issueActivityTitle}
                    onChange={(e) => setIssueActivityTitle(e.target.value)}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs font-bold"
                  />
                </div>

                {/* Live Editable Attendance Descriptive Paragraph */}
                {issueCertType === 'participant' && (
                  <div className="rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand">
                        <FileText className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'ar'
                            ? 'النص الوصفي أسفل اسم المشاركة (قابل للتعديل لهذه الورشة)'
                            : 'Attendance Descriptive Paragraph (Editable)'}
                        </span>
                      </label>
                      {issueBodyEdited && (
                        <button
                          type="button"
                          onClick={() => {
                            const w = workshops.find((x) => String(x.id) === issueWorkshopId);
                            const participantCfg = typeConfigs.find(
                              (tc) => tc.cert_type === 'participant'
                            );
                            setIssueCustomBody(
                              w?.custom_body_female_ar?.trim() ||
                                participantCfg?.body_female_ar ||
                                ''
                            );
                            setIssueBodyEdited(false);
                          }}
                          className="text-[11px] font-bold text-[#7D5A5F] hover:text-brand hover:underline cursor-pointer"
                        >
                          {lang === 'ar' ? 'إلغاء التعديل' : 'Reset'}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {CERTIFICATE_BODY_VARIABLES.filter((v) =>
                        (v.types as readonly string[]).includes('participant')
                      ).map((v) => (
                        <button
                          key={v.token}
                          type="button"
                          onClick={() => insertIssueBodyVariable(v.token)}
                          className="px-2 py-0.5 rounded-lg bg-white border border-[#ECCACA] hover:bg-[#F9E0DF] text-[10px] font-bold text-brand cursor-pointer"
                          title={v.token}
                        >
                          + {lang === 'ar' ? v.labelAr : v.labelEn}
                        </button>
                      ))}
                    </div>

                    <textarea
                      ref={issueBodyRef}
                      dir="rtl"
                      rows={3}
                      value={issueCustomBody}
                      onChange={(e) => {
                        setIssueCustomBody(e.target.value);
                        setIssueBodyEdited(true);
                      }}
                      className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3 py-2 text-xs leading-relaxed text-right focus:border-brand focus:outline-none"
                    />

                    {issueBodyEdited && isAdmin && (
                      <label className="flex items-center gap-2 text-[11px] font-bold text-[#4B2328] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveBodyToWorkshop}
                          onChange={(e) => setSaveBodyToWorkshop(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#722731]"
                        />
                        <span>
                          {lang === 'ar'
                            ? 'حفظ هذا النص المخصص لهذه الورشة لاستخدامه في الشهادات القادمة أيضاً'
                            : 'Save this custom paragraph to this workshop for future certificates'}
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {/* Extra Contributor Fields (Role + Optional Volunteer Hours) */}
                {issueCertType === 'contributor' && (
                  <div className="rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-3.5 space-y-3">
                    <div>
                      <label className="block text-xs font-extrabold text-brand mb-1">
                        {lang === 'ar' ? 'الدور أو المسمى (اختر أو اكتب دوراً مخصصاً) *' : 'Contributor Role *'}
                      </label>
                      <input
                        value={issueRoleTitle}
                        onChange={(e) => setIssueRoleTitle(e.target.value)}
                        placeholder={lang === 'ar' ? 'مثال: مصممة، ميسّرة، منسقة...' : 'e.g. Designer'}
                        className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3 py-2 text-xs font-bold"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {CONTRIBUTOR_ROLES.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setIssueRoleTitle(r.female)}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold cursor-pointer ${
                              issueRoleTitle === r.female
                                ? 'bg-brand text-white'
                                : 'bg-white border border-[#ECCACA] text-brand hover:bg-[#F9E0DF]'
                            }`}
                          >
                            {r.female}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-xs pt-1 border-t border-[#F0D6D5]">
                      <span className="font-bold text-[#4B2328]">
                        {lang === 'ar'
                          ? 'ساعات مساهمة تطوعية فعلية (اتركها 0 لإخفاء الساعات):'
                          : 'Actual contribution hours (0 = hidden):'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={issueContribHours}
                        onChange={(e) => setIssueContribHours(Number(e.target.value) || 0)}
                        className="w-20 rounded-lg border border-[#E7CBCB] bg-white px-2 py-1 text-center font-bold"
                      />
                    </div>
                  </div>
                )}

                {/* Step 3: Select 1 or Multiple Recipients */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-[#4B2328]">
                      {lang === 'ar'
                        ? `3. اختر المستفيدين (${issueSelectedPIds.length} محدد)`
                        : `3. Select Recipients (${issueSelectedPIds.length})`}
                    </label>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {assignedEligibleIds.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => setIssueSelectedPIds(assignedEligibleIds)}
                            className="px-2 py-0.5 rounded-lg bg-[#F9E0DF] text-brand font-extrabold hover:bg-[#F3CECC] cursor-pointer"
                          >
                            {lang === 'ar'
                              ? `تحديد المعينين لهذه الورشة (${assignedEligibleIds.length})`
                              : `Select Assigned (${assignedEligibleIds.length})`}
                          </button>
                          <span className="text-[#D4B6B8]">|</span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setIssueSelectedPIds(
                            issueParticipants
                              .filter((p) => (p.has_active_cert_for_workshop ?? 0) === 0)
                              .map((p) => p.id)
                          )
                        }
                        className="font-bold text-brand hover:underline cursor-pointer"
                      >
                        {t('selectAllEligible')}
                      </button>
                      <span className="text-[#D4B6B8]">|</span>
                      <button
                        type="button"
                        onClick={() => setIssueSelectedPIds([])}
                        className="font-bold text-[#7D5A5F] hover:underline cursor-pointer"
                      >
                        {t('clearSelection')}
                      </button>
                    </div>
                  </div>

                  <input
                    value={issueSearch}
                    onChange={(e) => setIssueSearch(e.target.value)}
                    placeholder={t('search')}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs"
                  />

                  <div className="border border-[#F0D6D5] rounded-2xl max-h-52 overflow-y-auto divide-y divide-[#FAF0F0]">
                    {filteredIssueParticipants.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#8A676C]">
                        {lang === 'ar'
                          ? 'لا يوجد أشخاص مسجلون حالياً — يمكنك إضافتهم من قسم "المشاركون والاستيراد".'
                          : 'No people registered yet — add or import them from the Participants section.'}
                      </div>
                    ) : (
                      filteredIssueParticipants.map((p) => {
                      const alreadyIssued = (p.has_active_cert_for_workshop ?? 0) > 0;
                      const selected = issueSelectedPIds.includes(p.id);
                      const isAssignedHere = (p.is_assigned_to_workshop ?? 0) === 1;
                      const effectiveGender = genderOverrides[p.id] || p.gender || 'female';

                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                            alreadyIssued
                              ? 'bg-amber-50/50 opacity-75'
                              : isAssignedHere
                              ? 'bg-[#FDF6F6]/70 hover:bg-[#F9E0DF]/35'
                              : 'hover:bg-[#FDF6F6]'
                          }`}
                        >
                          <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={alreadyIssued}
                              checked={selected}
                              onChange={() => {
                                const willSelect = !selected;
                                setIssueSelectedPIds((prev) =>
                                  prev.includes(p.id)
                                    ? prev.filter((x) => x !== p.id)
                                    : [...prev, p.id]
                                );
                                if (
                                  willSelect &&
                                  !workshopManuallyChosen &&
                                  issueSelectedPIds.length === 0 &&
                                  p.assigned_workshop_id &&
                                  String(p.assigned_workshop_id) !== issueWorkshopId
                                ) {
                                  const matchedW = workshops.find(
                                    (w) => w.id === p.assigned_workshop_id
                                  );
                                  if (matchedW) {
                                    setWorkshopManuallyChosen(true);
                                    setIssueWorkshopId(String(matchedW.id));
                                    setIssueActivityTitle(
                                      issueCertType === 'contributor'
                                        ? activeOrg?.name_ar || matchedW.title_ar
                                        : matchedW.title_ar
                                    );
                                    setIssueActivityDate(
                                      matchedW.date || new Date().toISOString().slice(0, 10)
                                    );
                                  }
                                }
                                if (issueCertType === 'contributor' && p.default_contributor_role) {
                                  setIssueRoleTitle(p.default_contributor_role);
                                }
                              }}
                              className="w-4 h-4 accent-[#722731]"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-[#2B171A] truncate flex items-center gap-1.5">
                                <span className="truncate">{p.full_name_ar}</span>
                                {isAssignedHere && (
                                  <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[#F9E0DF] text-brand text-[9px] font-extrabold">
                                    {lang === 'ar' ? 'معيّن لهذه الورشة' : 'Assigned'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#8A676C] truncate">
                                {(p.roles || [])
                                  .map((r) => CERTIFICATE_TYPE_LABELS[r].shortAr)
                                  .join(' • ')}
                                {!isAssignedHere && p.assigned_workshop_title_ar
                                  ? ` • ${p.assigned_workshop_title_ar}`
                                  : ''}
                              </div>
                            </div>
                          </label>

                          {alreadyIssued ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                              {lang === 'ar' ? 'صدرت بهذا النوع (ممنوع التكرار)' : 'Duplicate Blocked'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setGenderOverrides((prev) => ({
                                  ...prev,
                                  [p.id]: effectiveGender === 'female' ? 'male' : 'female',
                                }))
                              }
                              className="shrink-0 px-2 py-0.5 rounded-lg bg-[#FDF6F6] border border-[#ECCACA] text-[10px] font-bold text-brand cursor-pointer"
                            >
                              {effectiveGender === 'female' ? 'مؤنث' : 'مذكر'}
                            </button>
                          )}
                        </div>
                      );
                    })
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Live Unified Master Preview Before Issuing */}
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-brand">
                    {lang === 'ar'
                      ? 'معاينة الشهادة قبل الإصدار (التصميم الرئيسي الموحد)'
                      : 'Live Preview Before Issuance'}
                  </span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F9E0DF] text-brand">
                    {CERTIFICATE_TYPE_LABELS[issueCertType].shortAr}
                  </span>
                </div>
                <div className="bg-[#F6EDED] rounded-2xl p-3">
                  {master && activeIssueTypeConfig && issueLiveRenderData ? (
                    <CertificatePreview
                      master={master}
                      typeConfig={activeIssueTypeConfig}
                      data={issueLiveRenderData}
                    />
                  ) : (
                    <div className="py-20 text-center text-xs text-[#8A676C]">{t('noData')}</div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#F5E1E0] bg-[#FDF9F9] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-bold text-[#6B454B]">
                {lang === 'ar'
                  ? `سيتم توليد رقم فريد ورمز QR لكل شهادة (${issueSelectedPIds.length} محدد)`
                  : `Unique ID & QR code will be created for ${issueSelectedPIds.length} recipient(s)`}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIssueOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#ECCACA] text-sm font-bold text-[#5A353A] cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  disabled={issueBusy || issueSelectedPIds.length === 0}
                  onClick={handleIssueSubmit}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {issueBusy
                      ? t('loading')
                      : `${t('confirmIssue')} (${issueSelectedPIds.length})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================== PREVIEW CERTIFICATE MODAL ======================== */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-[#F0D6D5]">
            <div className="p-4 sm:p-5 border-b border-[#F5E1E0] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#2B171A] flex items-center gap-2">
                  <span className="font-mono text-brand" dir="ltr">
                    {previewModal.certificate.certificate_code}
                  </span>
                  <span>—</span>
                  <span>{previewModal.certificate.participant_name_ar}</span>
                </h2>
                <p className="text-xs text-[#7D5A5F]">
                  {CERTIFICATE_TYPE_LABELS[previewModal.certificate.cert_type || 'participant'].ar}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyVerifyLink(previewModal.certificate.certificate_code)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FDF6F6] border border-[#ECCACA] text-xs font-bold text-[#4B2328] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('copyLink')}</span>
                </button>
                <button
                  onClick={() => handleDownloadPdf(previewModal.certificate)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('downloadPdf')}</span>
                </button>
                <button
                  onClick={() => setPreviewModal(null)}
                  className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 bg-[#F6EDED]">
              <CertificatePreview
                master={previewModal.master}
                typeConfig={previewModal.typeConfig}
                data={previewModal.renderData}
              />
            </div>
          </div>
        </div>
      )}

      {/* ======================== REVOKE CERTIFICATE MODAL ======================== */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-red-200 overflow-hidden">
            <div className="p-5 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-800">
                <AlertOctagon className="w-5 h-5" />
                <h2 className="text-base font-extrabold">{t('revokeCertificate')}</h2>
              </div>
              <button
                onClick={() => setRevokeTarget(null)}
                className="p-1 rounded-lg text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRevoke} className="p-6 space-y-4">
              <div className="rounded-xl bg-[#FDF8F8] border border-[#F0D6D5] p-3 text-xs space-y-1">
                <div className="font-mono font-bold text-brand" dir="ltr">
                  {revokeTarget.certificate_code}
                </div>
                <div className="font-bold text-[#2B171A]">{revokeTarget.participant_name_ar}</div>
                <div className="text-[#7D5A5F]">
                  {revokeTarget.activity_title_ar || revokeTarget.workshop_title_ar}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B2328] mb-1.5">
                  {t('revokeReason')} *
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'مثال: تصحيح الاسم أو تعديل الدور وإصدار شهادة بديلة...'
                      : 'e.g. Name correction or replacement certificate...'
                  }
                  className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRevokeTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#ECCACA] text-sm font-bold text-[#5A353A] cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={revokeBusy}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {revokeBusy ? t('loading') : t('revokeConfirm')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
