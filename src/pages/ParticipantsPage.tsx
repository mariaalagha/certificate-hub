import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CheckSquare,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Link2,
  Presentation,
  Search,
  Square,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, downloadBlob } from '../lib/api';
import {
  CERTIFICATE_TYPE_LABELS,
  CONTRIBUTOR_ROLES,
  type Certificate,
  type CertificateType,
  type Participant,
  type RecipientGender,
  type Workshop,
} from '../../shared/types';

interface ImportPreviewRow {
  rowNumber: number;
  full_name_ar: string;
  full_name_en: string;
  email: string;
  phone: string;
  national_id: string;
  affiliation: string;
  notes: string;
  status: 'valid' | 'duplicate_db' | 'duplicate_file' | 'invalid';
  message: string;
}

interface ImportPreviewResponse {
  filename: string;
  total: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  rows: ImportPreviewRow[];
}

export const ParticipantsPage: React.FC = () => {
  const { lang, t, activeOrg, user, notify } = useApp();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | CertificateType>('all');
  const [workshopFilter, setWorkshopFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);

  // Bulk Selection & Bulk Workshop Assignment State
  const [selectedPIds, setSelectedPIds] = useState<number[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkWorkshopId, setBulkWorkshopId] = useState<string>('');
  const [bulkReplaceExisting, setBulkReplaceExisting] = useState<boolean>(true);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    full_name_ar: '',
    full_name_en: '',
    email: '',
    phone: '',
    national_id: '',
    affiliation: '',
    notes: '',
    gender: 'female' as RecipientGender,
    roles: ['participant'] as CertificateType[],
    default_contributor_role: '',
    assigned_workshop_id: '' as string,
  });

  // Person Certificate History Modal
  const [historyModal, setHistoryModal] = useState<{
    participant: Participant;
    certificates: Certificate[];
  } | null>(null);

  // Import Wizard State
  const [importOpen, setImportOpen] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importRole, setImportRole] = useState<CertificateType>('participant');
  const [importGender, setImportGender] = useState<RecipientGender>('female');
  const [importWorkshopId, setImportWorkshopId] = useState<string>('');
  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(null);

  const loadWorkshops = useCallback(async () => {
    if (!activeOrg) return;
    try {
      const data = await apiFetch<{ workshops: Workshop[] }>(
        `/api/workshops?organizationId=${activeOrg.id}`
      );
      setWorkshops(data.workshops);
    } catch {
      // ignore silently
    }
  }, [activeOrg]);

  const loadParticipants = useCallback(async () => {
    if (!activeOrg) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        organizationId: String(activeOrg.id),
        search,
      });
      if (roleFilter !== 'all') params.set('role', roleFilter);
      if (workshopFilter) params.set('assignedWorkshopId', workshopFilter);
      const data = await apiFetch<{ participants: Participant[] }>(
        `/api/participants?${params.toString()}`
      );
      setParticipants(data.participants);
      setSelectedPIds((prev) =>
        prev.filter((id) => data.participants.some((p) => p.id === id))
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Failed to load', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, search, roleFilter, workshopFilter, lang, notify]);

  useEffect(() => {
    loadWorkshops();
  }, [loadWorkshops]);

  useEffect(() => {
    loadParticipants();
  }, [loadParticipants]);

  useEffect(() => {
    if (searchParams.get('import') === '1') {
      setImportOpen(true);
      searchParams.delete('import');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const allSelected =
    participants.length > 0 && selectedPIds.length === participants.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedPIds([]);
    } else {
      setSelectedPIds(participants.map((p) => p.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedPIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openBulkWorkshopModal = () => {
    if (selectedPIds.length === 0) {
      notify(
        lang === 'ar'
          ? 'يرجى تحديد مشارك واحد على الأقل من الجدول أولاً'
          : 'Please select at least one participant from the table first',
        'error'
      );
      return;
    }
    const selectedPeople = participants.filter((p) => selectedPIds.includes(p.id));
    const existingWId =
      selectedPeople.find((p) => p.assigned_workshop_id)?.assigned_workshop_id ??
      workshops[0]?.id;
    setBulkWorkshopId(existingWId ? String(existingWId) : '');
    setBulkReplaceExisting(true);
    setBulkModalOpen(true);
  };

  const handleBulkAssignWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !bulkWorkshopId || selectedPIds.length === 0) {
      notify(
        lang === 'ar'
          ? 'يرجى اختيار الورشة أو التدريب أولاً'
          : 'Please select a workshop first',
        'error'
      );
      return;
    }
    setBulkBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        workshop_id: number;
        workshop_title_ar: string;
        workshop_title_en: string;
        updatedCount: number;
      }>('/api/participants/bulk-assign-workshop', {
        method: 'POST',
        body: JSON.stringify({
          organization_id: activeOrg.id,
          workshop_id: Number(bulkWorkshopId),
          participant_ids: selectedPIds,
          replace_existing: bulkReplaceExisting,
        }),
      });
      notify(
        lang === 'ar'
          ? `تم ${bulkReplaceExisting ? 'تعيين' : 'ربط'} ورشة "${res.workshop_title_ar}" لعدد ${res.updatedCount} مشارك بنجاح`
          : `Assigned workshop "${res.workshop_title_en || res.workshop_title_ar}" to ${res.updatedCount} participant(s)`
      );
      setBulkModalOpen(false);
      setSelectedPIds([]);
      await loadParticipants();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Bulk assign failed', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkIssueSelected = () => {
    if (selectedPIds.length === 0) return;
    const selectedPeople = participants.filter((p) => selectedPIds.includes(p.id));
    const firstRole = selectedPeople[0]?.roles?.[0] || 'participant';
    const assignedWorkshopIds = Array.from(
      new Set(
        selectedPeople
          .map((p) => p.assigned_workshop_id)
          .filter((id): id is number => typeof id === 'number' && id > 0)
      )
    );
    const params = new URLSearchParams({
      issue: '1',
      certType: firstRole,
      participants: selectedPIds.join(','),
    });
    if (assignedWorkshopIds.length === 1) {
      params.set('workshopId', String(assignedWorkshopIds[0]));
    } else if (workshopFilter) {
      params.set('workshopId', workshopFilter);
    } else if (assignedWorkshopIds.length > 0) {
      params.set('workshopId', String(assignedWorkshopIds[0]));
    }
    navigate(`/certificates?${params.toString()}`);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({
      full_name_ar: '',
      full_name_en: '',
      email: '',
      phone: '',
      national_id: '',
      affiliation: '',
      notes: '',
      gender: 'female',
      roles: ['participant'],
      default_contributor_role: '',
      assigned_workshop_id: workshopFilter || '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Participant) => {
    setEditingId(p.id);
    setForm({
      full_name_ar: p.full_name_ar,
      full_name_en: p.full_name_en,
      email: p.email,
      phone: p.phone,
      national_id: p.national_id,
      affiliation: p.affiliation,
      notes: p.notes,
      gender: p.gender || 'female',
      roles: p.roles && p.roles.length > 0 ? p.roles : ['participant'],
      default_contributor_role: p.default_contributor_role || '',
      assigned_workshop_id: p.assigned_workshop_id ? String(p.assigned_workshop_id) : '',
    });
    setModalOpen(true);
  };

  const toggleRoleInForm = (role: CertificateType) => {
    setForm((prev) => {
      const exists = prev.roles.includes(role);
      if (exists && prev.roles.length === 1) return prev; // Keep at least one role
      return {
        ...prev,
        roles: exists ? prev.roles.filter((r) => r !== role) : [...prev.roles, role],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    try {
      const payload = {
        ...form,
        organization_id: activeOrg.id,
        assigned_workshop_id: form.assigned_workshop_id ? Number(form.assigned_workshop_id) : null,
      };
      if (editingId) {
        await apiFetch(`/api/participants/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify(lang === 'ar' ? 'تم تحديث بيانات وأدوار الشخص' : 'Person updated');
      } else {
        await apiFetch('/api/participants', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(lang === 'ar' ? 'تمت إضافة الشخص بنجاح' : 'Person added');
      }
      setModalOpen(false);
      await loadParticipants();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Save error', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t('confirmDelete'))) return;
    try {
      await apiFetch(`/api/participants/${id}`, { method: 'DELETE' });
      notify(lang === 'ar' ? 'تم حذف السجل' : 'Person deleted');
      await loadParticipants();
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Delete error', 'error');
    }
  };

  const openHistory = async (personId: number) => {
    try {
      const data = await apiFetch<{ participant: Participant; certificates: Certificate[] }>(
        `/api/participants/${personId}/certificates`
      );
      setHistoryModal(data);
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'History error', 'error');
    }
  };

  const handleFileSelected = async (file: File) => {
    if (!activeOrg) return;
    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('organization_id', String(activeOrg.id));
      const data = await apiFetch<ImportPreviewResponse>('/api/participants/import-preview', {
        method: 'POST',
        body: fd,
      });
      setPreviewData(data);
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Parse error', 'error');
    } finally {
      setImportLoading(false);
    }
  };

  const handleCommitImport = async (jumpToIssue = false) => {
    if (!activeOrg || !previewData) return;
    const rowsToSubmit = importWorkshopId
      ? previewData.rows.filter((r) => r.status === 'valid' || r.status === 'duplicate_db')
      : previewData.rows.filter((r) => r.status === 'valid');

    if (rowsToSubmit.length === 0) {
      notify(lang === 'ar' ? 'لا توجد سجلات صالحة للاستيراد' : 'No valid rows to import', 'error');
      return;
    }

    setImportLoading(true);
    try {
      const res = await apiFetch<{
        insertedCount: number;
        skippedCount: number;
        insertedIds: number[];
        allAffectedIds?: number[];
        workshop_id?: number | null;
      }>('/api/participants/import-commit', {
        method: 'POST',
        body: JSON.stringify({
          organization_id: activeOrg.id,
          default_role: importRole,
          default_gender: importGender,
          workshop_id: importWorkshopId ? Number(importWorkshopId) : null,
          rows: rowsToSubmit,
        }),
      });
      const linkedWorkshop = workshops.find((w) => w.id === res.workshop_id);
      const affectedIds =
        res.allAffectedIds && res.allAffectedIds.length > 0
          ? res.allAffectedIds
          : res.insertedIds;

      notify(
        lang === 'ar'
          ? linkedWorkshop
            ? `تم استيراد ${res.insertedCount} سجل وربط ${affectedIds.length} مشارك بورشة "${linkedWorkshop.title_ar}" بنجاح`
            : `تم استيراد ${res.insertedCount} سجل بنجاح`
          : linkedWorkshop
          ? `Imported ${res.insertedCount} row(s) and linked ${affectedIds.length} participant(s) to "${linkedWorkshop.title_en || linkedWorkshop.title_ar}"`
          : `Imported ${res.insertedCount} people successfully`
      );
      setImportOpen(false);
      setPreviewData(null);
      await loadParticipants();

      if (jumpToIssue && affectedIds.length > 0) {
        const params = new URLSearchParams({
          issue: '1',
          certType: importRole,
          participants: affectedIds.join(','),
        });
        if (res.workshop_id) {
          params.set('workshopId', String(res.workshop_id));
        }
        navigate(`/certificates?${params.toString()}`);
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Import failed', 'error');
    } finally {
      setImportLoading(false);
    }
  };

  const handleExport = async (format: 'xlsx' | 'csv') => {
    if (!activeOrg) return;
    try {
      await downloadBlob(
        `/api/exports/participants?format=${format}&organizationId=${activeOrg.id}`,
        `participants.${format}`
      );
      notify(lang === 'ar' ? 'تم تصدير القائمة بنجاح' : 'Exported successfully');
    } catch (err) {
      notify(err instanceof ApiError ? err.getLocalized(lang) : 'Export failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-[#F0D6D5] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#2B171A]">
            {lang === 'ar' ? 'الأشخاص والأدوار والاستيراد' : t('navParticipants')}
          </h1>
          <p className="text-sm text-[#7D5A5F] mt-1">
            {lang === 'ar'
              ? 'سجل موحد للمشاركين والمدربين والمساهمين — يمكن للشخص امتلاك أكثر من دور دون تكرار حسابه، مع استيراد Excel وCSV'
              : 'Unified people directory supporting multiple roles per person without duplicate accounts, plus Excel & CSV import'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={openBulkWorkshopModal}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
              selectedPIds.length > 0
                ? 'bg-brand bg-brand-hover text-white shadow-sm'
                : 'bg-white border border-[#ECCACA] hover:bg-[#FDF6F6] text-[#4B2328]'
            }`}
          >
            <Presentation className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? `تعيين ورشة للمشاركين المحددين${selectedPIds.length > 0 ? ` (${selectedPIds.length})` : ''}`
                : `Assign Workshop to Selected${selectedPIds.length > 0 ? ` (${selectedPIds.length})` : ''}`}
            </span>
          </button>
          <button
            onClick={() => {
              setPreviewData(null);
              setImportWorkshopId(workshopFilter || '');
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F9E0DF] hover:bg-[#F3CECC] text-brand text-sm font-bold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{t('importExcelCsv')}</span>
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold shadow-sm cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{lang === 'ar' ? 'إضافة شخص جديد' : t('addParticipant')}</span>
          </button>
        </div>
      </div>

      {/* Role Filter + Workshop Filter + Search + Export Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#9A7177] absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search')}
              className="w-full rounded-xl bg-white border border-[#ECCACA] ps-10 pe-4 py-2 text-sm focus:border-brand focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-xl bg-white border border-[#ECCACA] p-1 text-xs font-bold flex-wrap">
            {(
              [
                { id: 'all', ar: 'الكل', en: 'All' },
                { id: 'trainer', ar: 'مدربون', en: 'Trainers' },
                { id: 'participant', ar: 'مشاركون', en: 'Participants' },
                { id: 'contributor', ar: 'مساهمون وفريق العمل', en: 'Contributors' },
              ] as const
            ).map((rf) => (
              <button
                key={rf.id}
                onClick={() => setRoleFilter(rf.id)}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  roleFilter === rf.id
                    ? 'bg-brand text-white'
                    : 'text-[#5A353A] hover:bg-[#FDF6F6]'
                }`}
              >
                {lang === 'ar' ? rf.ar : rf.en}
              </button>
            ))}
          </div>

          <select
            value={workshopFilter}
            onChange={(e) => setWorkshopFilter(e.target.value)}
            className="rounded-xl bg-white border border-[#ECCACA] px-3 py-2 text-xs font-bold text-[#4B2328] max-w-[240px]"
          >
            <option value="">
              {lang === 'ar' ? 'كل الورش والتدريبات' : 'All Workshops'}
            </option>
            {workshops.map((w) => (
              <option key={w.id} value={w.id}>
                {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
              </option>
            ))}
          </select>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#ECCACA] hover:bg-[#FDF6F6] text-xs font-bold text-[#4B2328] cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-brand" />
              <span>{t('exportExcel')}</span>
            </button>
            <button
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#ECCACA] hover:bg-[#FDF6F6] text-xs font-bold text-[#4B2328] cursor-pointer"
            >
              <Download className="w-4 h-4 text-brand" />
              <span>{t('exportCsv')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Bulk Action Bar (shown when 1+ participants selected) */}
      {selectedPIds.length > 0 && (
        <div className="rounded-2xl bg-[#F9E0DF]/80 border border-brand/25 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-brand text-white text-xs font-extrabold">
              {lang === 'ar'
                ? `تم تحديد ${selectedPIds.length} مشارك`
                : `${selectedPIds.length} selected`}
            </span>
            <button
              type="button"
              onClick={() => setSelectedPIds([])}
              className="text-xs font-bold text-[#5A353A] hover:text-brand hover:underline cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء التحديد' : 'Clear selection'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openBulkWorkshopModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand bg-brand-hover text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Presentation className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? 'تعيين ورشة للمشاركين المحددين'
                  : 'Assign Workshop to Selected'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleBulkIssueSelected}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-brand/30 hover:bg-[#FDF6F6] text-brand text-xs font-bold cursor-pointer"
            >
              <Award className="w-4 h-4" />
              <span>
                {lang === 'ar' ? 'إصدار شهادات للمحددين' : 'Issue Certificates for Selected'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* People Table */}
      <div className="bg-white rounded-2xl border border-[#F0D6D5] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FDF6F6] border-b border-[#F0D6D5] text-xs text-[#6B454B]">
                <th className="py-3.5 px-4 w-10">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    title={lang === 'ar' ? 'تحديد الكل' : 'Select All'}
                    className="text-brand cursor-pointer flex items-center"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4 text-[#B89296]" />
                    )}
                  </button>
                </th>
                <th className="py-3.5 px-4 text-start font-extrabold">{t('fullNameAr')}</th>
                <th className="py-3.5 px-4 text-start font-extrabold">
                  {lang === 'ar' ? 'الورشة / التدريب المعين' : 'Assigned Workshop'}
                </th>
                <th className="py-3.5 px-4 text-start font-extrabold">
                  {lang === 'ar' ? 'الأدوار المسجلة' : 'Roles'}
                </th>
                <th className="py-3.5 px-4 text-start font-extrabold">{t('email')}</th>
                <th className="py-3.5 px-4 text-start font-extrabold">{t('affiliation')}</th>
                <th className="py-3.5 px-4 text-center font-extrabold">
                  {lang === 'ar' ? 'سجل الشهادات' : 'Certificates'}
                </th>
                <th className="py-3.5 px-4 text-end font-extrabold">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF0F0]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-brand font-bold">
                    {t('loading')}
                  </td>
                </tr>
              ) : participants.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#8A676C]">
                    {t('noData')}
                  </td>
                </tr>
              ) : (
                participants.map((p) => {
                  const checked = selectedPIds.includes(p.id);
                  const quickIssueParams = new URLSearchParams({
                    issue: '1',
                    certType: p.roles?.[0] || 'participant',
                    participants: String(p.id),
                  });
                  if (p.assigned_workshop_id) {
                    quickIssueParams.set('workshopId', String(p.assigned_workshop_id));
                  }

                  return (
                  <tr
                    key={p.id}
                    className={`hover:bg-[#FDF9F9] ${checked ? 'bg-[#F9E0DF]/25' : ''}`}
                  >
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSelectOne(p.id)}
                        className="text-brand cursor-pointer flex items-center"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4 text-[#B89296]" />
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#2B171A] flex items-center gap-2">
                        <span>{p.full_name_ar}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FDF6F6] border border-[#ECCACA] text-[#7D5A5F]">
                          {p.gender === 'male'
                            ? lang === 'ar'
                              ? 'ذكر'
                              : 'M'
                            : lang === 'ar'
                            ? 'أنثى'
                            : 'F'}
                        </span>
                      </div>
                      {p.full_name_en && (
                        <div className="text-xs text-[#8A676C]" dir="ltr">
                          {p.full_name_en}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {p.assigned_workshop_title_ar ? (
                        <div className="flex flex-wrap gap-1 max-w-[240px]">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F9E0DF] text-brand border border-brand/20 text-[11px] font-bold">
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[180px]">
                              {lang === 'ar'
                                ? p.assigned_workshop_title_ar
                                : p.assigned_workshop_title_en || p.assigned_workshop_title_ar}
                            </span>
                          </span>
                          {p.assigned_workshops && p.assigned_workshops.length > 1 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FDF6F6] border border-[#ECCACA] text-[#7D5A5F] text-[10px] font-bold">
                              +{p.assigned_workshops.length - 1}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[#9A7177]">
                          {lang === 'ar' ? 'غير معين' : 'Unassigned'}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {(p.roles || ['participant']).map((role) => (
                          <span
                            key={role}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              role === 'trainer'
                                ? 'bg-brand text-white'
                                : role === 'contributor'
                                ? 'bg-[#F9E0DF] text-brand border border-brand/25'
                                : 'bg-[#FDF6F6] text-[#5A353A] border border-[#ECCACA]'
                            }`}
                          >
                            {lang === 'ar'
                              ? CERTIFICATE_TYPE_LABELS[role].shortAr
                              : CERTIFICATE_TYPE_LABELS[role].shortEn}
                          </span>
                        ))}
                        {p.default_contributor_role && (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-brand/30 text-brand text-[11px] font-bold">
                            {p.default_contributor_role}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A353A]" dir="ltr">
                      {p.email || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A353A]">{p.affiliation || '—'}</td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => openHistory(p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F9E0DF] hover:bg-[#F2CECC] text-brand text-xs font-bold cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>{p.certificates_count ?? 0}</span>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            navigate(`/certificates?${quickIssueParams.toString()}`)
                          }
                          title={t('quickIssue')}
                          className="p-1.5 rounded-lg bg-[#F9E0DF]/80 text-brand hover:bg-[#F9E0DF] cursor-pointer"
                        >
                          <Award className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEdit(p)}
                          title={t('edit')}
                          className="p-1.5 rounded-lg text-[#5A353A] hover:bg-[#F9E0DF]/60 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => handleDelete(p.id)}
                            title={t('delete')}
                            className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Add/Edit Person & Multi-Roles Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#F0D6D5]">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#2B171A]">
                {editingId ? t('editParticipant') : lang === 'ar' ? 'إضافة شخص وأدواره' : 'Add Person & Roles'}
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
                    {t('fullNameAr')} *
                  </label>
                  <input
                    required
                    value={form.full_name_ar}
                    onChange={(e) => setForm({ ...form, full_name_ar: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('fullNameEn')}
                  </label>
                  <input
                    value={form.full_name_en}
                    onChange={(e) => setForm({ ...form, full_name_en: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Gender + Multi-Role Selector */}
              <div className="rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-4 space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-[#4B2328] mb-1.5">
                    {lang === 'ar' ? 'صيغة الخطاب في الشهادة (مؤنث / مذكر)' : 'Certificate Grammar Gender'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, gender: 'female' })}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        form.gender === 'female'
                          ? 'bg-brand text-white border-brand'
                          : 'bg-white text-[#5A353A] border-[#E7CBCB]'
                      }`}
                    >
                      {lang === 'ar' ? 'أنثى (حضرت / جهودها / مدربة / مصممة)' : 'Female'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, gender: 'male' })}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        form.gender === 'male'
                          ? 'bg-brand text-white border-brand'
                          : 'bg-white text-[#5A353A] border-[#E7CBCB]'
                      }`}
                    >
                      {lang === 'ar' ? 'ذكر (حضر / جهوده / مدرب / مصمم)' : 'Male'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#4B2328] mb-1.5">
                    {lang === 'ar'
                      ? 'الأدوار داخل المبادرة (يمكن اختيار أكثر من دور لنفس الشخص)'
                      : 'Roles in Initiative (Multiple Roles Allowed)'}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['trainer', 'participant', 'contributor'] as CertificateType[]).map((role) => {
                      const active = form.roles.includes(role);
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => toggleRoleInForm(role)}
                          className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                            active
                              ? 'bg-[#F9E0DF] text-brand border-brand'
                              : 'bg-white text-[#5A353A] border-[#E7CBCB]'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {lang === 'ar'
                            ? CERTIFICATE_TYPE_LABELS[role].shortAr
                            : CERTIFICATE_TYPE_LABELS[role].shortEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {form.roles.includes('contributor') && (
                  <div>
                    <label className="block text-xs font-bold text-[#4B2328] mb-1">
                      {lang === 'ar' ? 'مسمى دور المساهمة الافتراضي (أو اكتب دوراً مخصصاً)' : 'Default Contributor Role'}
                    </label>
                    <input
                      value={form.default_contributor_role}
                      onChange={(e) =>
                        setForm({ ...form, default_contributor_role: e.target.value })
                      }
                      placeholder={lang === 'ar' ? 'مثال: مصممة، ميسّرة، منسقة...' : 'e.g. Designer, Facilitator'}
                      className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {CONTRIBUTOR_ROLES.map((r) => {
                        const label = form.gender === 'male' ? r.male : r.female;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() =>
                              setForm({ ...form, default_contributor_role: label })
                            }
                            className="px-2 py-0.5 rounded-full bg-white border border-[#ECCACA] text-[11px] font-bold text-brand hover:bg-[#F9E0DF] cursor-pointer"
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    {t('phone')}
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('affiliation')}
                  </label>
                  <input
                    value={form.affiliation}
                    onChange={(e) => setForm({ ...form, affiliation: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {t('nationalId')}
                  </label>
                  <input
                    value={form.national_id}
                    onChange={(e) => setForm({ ...form, national_id: e.target.value })}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B2328] mb-1">
                  {lang === 'ar'
                    ? 'الورشة / التدريب المعين (اختياري — يظهر تلقائياً عند الإصدار)'
                    : 'Assigned Workshop / Training (Optional)'}
                </label>
                <select
                  value={form.assigned_workshop_id}
                  onChange={(e) =>
                    setForm({ ...form, assigned_workshop_id: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-sm bg-white"
                >
                  <option value="">
                    {lang === 'ar' ? '— بدون تعيين ورشة —' : '— Unassigned —'}
                  </option>
                  {workshops.map((w) => (
                    <option key={w.id} value={w.id}>
                      {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
                      {w.date ? ` (${w.date})` : ''}
                    </option>
                  ))}
                </select>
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

      {/* Person Certificate History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-[#F0D6D5] overflow-hidden">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-[#2B171A]">
                  {lang === 'ar' ? 'سجل الشهادات السابقة' : 'Certificate History'} —{' '}
                  {historyModal.participant.full_name_ar}
                </h2>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {(historyModal.participant.roles || []).map((r) => (
                    <span
                      key={r}
                      className="px-2 py-0.5 rounded-full bg-[#F9E0DF] text-brand text-[11px] font-bold"
                    >
                      {CERTIFICATE_TYPE_LABELS[r].shortAr}
                    </span>
                  ))}
                </div>
              </div>
              <button
                onClick={() => setHistoryModal(null)}
                className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              {historyModal.certificates.length === 0 ? (
                <div className="text-center py-10 text-sm text-[#8A676C]">{t('noData')}</div>
              ) : (
                historyModal.certificates.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-[#F0D6D5] bg-[#FDF9F9] p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-brand" dir="ltr">
                          {c.certificate_code}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F9E0DF] text-brand text-[11px] font-bold">
                          {CERTIFICATE_TYPE_LABELS[c.cert_type || 'participant'].shortAr}
                          {c.role_title && c.cert_type === 'contributor' ? ` — ${c.role_title}` : ''}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            c.status === 'active'
                              ? 'bg-white border border-brand/30 text-brand'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {c.status === 'active' ? t('active') : t('revoked')}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#2B171A]">
                        {c.activity_title_ar || c.workshop_title_ar}
                      </div>
                      <div className="text-xs text-[#7D5A5F]">
                        {t('issuedAt')}: {c.issued_at.slice(0, 10)}
                      </div>
                    </div>

                    <button
                      onClick={() =>
                        downloadBlob(`/api/certificates/${c.id}/pdf`, `${c.certificate_code}.pdf`)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Excel / CSV Import Wizard Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-[#F0D6D5] overflow-hidden">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-5 h-5 text-brand" />
                <h2 className="text-lg font-extrabold text-[#2B171A]">{t('importExcelCsv')}</h2>
              </div>
              <button
                onClick={() => setImportOpen(false)}
                className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-4">
                <div className="text-xs text-[#4B2328] space-y-1">
                  <div className="font-extrabold">
                    {lang === 'ar'
                      ? 'يدعم الأعمدة العربية والإنجليزية تلقائياً (الاسم، البريد الإلكتروني، الجوال، الجهة...)'
                      : 'Automatically detects Arabic & English columns'}
                  </div>
                  <div className="text-[#7D5A5F]">.xlsx • .csv (UTF-8)</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      '/api/participants/import-template',
                      'participants-import-template.xlsx'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#ECCACA] text-xs font-bold text-brand hover:bg-[#F9E0DF]/50 shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{t('downloadImportTemplate')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {lang === 'ar' ? 'الورشة / التدريب لجميع المستوردين' : 'Workshop for All Imported'}
                  </label>
                  <select
                    value={importWorkshopId}
                    onChange={(e) => setImportWorkshopId(e.target.value)}
                    className="w-full rounded-xl border border-brand/40 bg-[#FDF6F6] px-3 py-2 text-xs font-bold text-[#2B171A]"
                  >
                    <option value="">
                      {lang === 'ar'
                        ? '— بدون تعيين ورشة حالياً —'
                        : '— No workshop selected —'}
                    </option>
                    {workshops.map((w) => (
                      <option key={w.id} value={w.id}>
                        {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
                        {w.date ? ` (${w.date})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {lang === 'ar' ? 'الدور الافتراضي للمستوردين' : 'Default Role for Imported'}
                  </label>
                  <select
                    value={importRole}
                    onChange={(e) => setImportRole(e.target.value as CertificateType)}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs font-bold"
                  >
                    <option value="participant">مشارك / مشاركة</option>
                    <option value="trainer">مدرب / مدربة</option>
                    <option value="contributor">مساهم / عضو فريق العمل</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B2328] mb-1">
                    {lang === 'ar' ? 'صيغة الخطاب الافتراضية' : 'Default Gender'}
                  </label>
                  <select
                    value={importGender}
                    onChange={(e) => setImportGender(e.target.value as RecipientGender)}
                    className="w-full rounded-xl border border-[#E7CBCB] px-3 py-2 text-xs font-bold"
                  >
                    <option value="female">أنثى (مشاركة / مدربة / مساهمة)</option>
                    <option value="male">ذكر (مشارك / مدرب / مساهم)</option>
                  </select>
                </div>
              </div>

              {importWorkshopId && (
                <div className="rounded-xl bg-[#F9E0DF]/60 border border-brand/20 px-3.5 py-2.5 text-xs font-bold text-brand flex items-center gap-2">
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'سيتم ربط جميع الأسماء المستوردة (والمسجلين مسبقاً ضمن الملف) تلقائياً بهذه الورشة، وستظهر تلقائياً عند إصدار الشهادات.'
                      : 'All imported (and matched existing) people will be linked automatically to this workshop for certificate issuance.'}
                  </span>
                </div>
              )}

              <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#DFBABA] hover:border-brand bg-[#FDF9F9] p-8 text-center cursor-pointer transition-colors">
                <Upload className="w-8 h-8 text-brand" />
                <span className="text-sm font-extrabold text-[#2B171A]">
                  {importLoading ? t('loading') : t('uploadFilePrompt')}
                </span>
                <span className="text-xs text-[#8A676C]">
                  {previewData?.filename || 'Excel (.xlsx) / CSV (.csv)'}
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelected(f);
                  }}
                />
              </label>

              {previewData && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-[#FDF6F6] border border-[#ECCACA] p-3 text-center">
                      <div className="text-xl font-extrabold text-brand">
                        {previewData.validCount}
                      </div>
                      <div className="text-xs font-bold text-[#4B2328]">{t('validRows')}</div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
                      <div className="text-xl font-extrabold text-amber-700">
                        {previewData.duplicateCount}
                      </div>
                      <div className="text-xs font-bold text-amber-800">{t('duplicateRows')}</div>
                    </div>
                    <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-center">
                      <div className="text-xl font-extrabold text-red-700">
                        {previewData.invalidCount}
                      </div>
                      <div className="text-xs font-bold text-red-800">{t('invalidRows')}</div>
                    </div>
                  </div>

                  <div className="border border-[#F0D6D5] rounded-2xl overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#FDF6F6] sticky top-0">
                        <tr className="border-b border-[#F0D6D5] text-[#6B454B]">
                          <th className="py-2 px-3 text-start">#</th>
                          <th className="py-2 px-3 text-start">{t('fullNameAr')}</th>
                          <th className="py-2 px-3 text-start">{t('email')}</th>
                          <th className="py-2 px-3 text-start">{t('status')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#FAF0F0]">
                        {previewData.rows.map((row) => (
                          <tr key={row.rowNumber}>
                            <td className="py-2 px-3 font-mono text-[#8A676C]">{row.rowNumber}</td>
                            <td className="py-2 px-3 font-bold text-[#2B171A]">
                              {row.full_name_ar || '—'}
                            </td>
                            <td className="py-2 px-3" dir="ltr">
                              {row.email || '—'}
                            </td>
                            <td className="py-2 px-3">
                              {row.status === 'valid' ? (
                                <span className="inline-flex items-center gap-1 text-brand font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {lang === 'ar' ? 'صالح' : 'Valid'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  {row.message}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#F5E1E0] bg-[#FDF9F9] flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#ECCACA] text-sm font-bold text-[#5A353A] cursor-pointer"
              >
                {t('cancel')}
              </button>
              {previewData &&
                (previewData.validCount > 0 ||
                  (Boolean(importWorkshopId) &&
                    previewData.rows.some((r) => r.status === 'duplicate_db'))) && (
                  <>
                    <button
                      type="button"
                      disabled={importLoading}
                      onClick={() => handleCommitImport(false)}
                      className="px-4 py-2 rounded-xl bg-[#F9E0DF] hover:bg-[#F1CECC] text-brand text-sm font-bold cursor-pointer disabled:opacity-50"
                    >
                      {t('commitImport')} (
                      {importWorkshopId
                        ? previewData.rows.filter(
                            (r) => r.status === 'valid' || r.status === 'duplicate_db'
                          ).length
                        : previewData.validCount}
                      )
                    </button>
                    <button
                      type="button"
                      disabled={importLoading}
                      onClick={() => handleCommitImport(true)}
                      className="px-4 py-2 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                    >
                      {t('importAndIssue')}
                    </button>
                  </>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Assign / Change Workshop Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-[#F0D6D5] overflow-hidden">
            <div className="p-5 border-b border-[#F5E1E0] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Presentation className="w-5 h-5 text-brand" />
                <div>
                  <h2 className="text-base font-extrabold text-[#2B171A]">
                    {lang === 'ar'
                      ? 'تعيين أو تغيير الورشة للمشاركين المحددين'
                      : 'Assign or Change Workshop in Bulk'}
                  </h2>
                  <p className="text-xs text-[#7D5A5F]">
                    {lang === 'ar'
                      ? `سيتم تطبيق التعيين تلقائياً على ${selectedPIds.length} مشارك محدد`
                      : `Will be applied automatically to ${selectedPIds.length} selected participant(s)`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="p-1.5 rounded-xl bg-[#F9E0DF]/70 text-brand cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkAssignWorkshop} className="p-6 space-y-4">
              {workshops.length === 0 ? (
                <div className="rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-4 text-xs text-[#5A353A] space-y-2">
                  <p className="font-bold text-brand">
                    {lang === 'ar'
                      ? 'لا توجد ورش أو تدريبات مسجلة بعد.'
                      : 'No workshops registered yet.'}
                  </p>
                  <p>
                    {lang === 'ar'
                      ? 'يرجى إضافة ورشة أو تدريب أولاً من قسم «الورش والتدريبات» ثم العودة لتعيينها للمشاركين.'
                      : 'Please create a workshop first from the Workshops section.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkModalOpen(false);
                      navigate('/workshops');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer"
                  >
                    {lang === 'ar' ? 'الانتقال إلى قسم الورش والتدريبات' : 'Go to Workshops'}
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-extrabold text-[#4B2328] mb-1.5">
                      {lang === 'ar'
                        ? 'اختر الورشة أو التدريب من القائمة المسجلة *'
                        : 'Select Registered Workshop / Training *'}
                    </label>
                    <select
                      required
                      value={bulkWorkshopId}
                      onChange={(e) => setBulkWorkshopId(e.target.value)}
                      className="w-full rounded-xl border border-[#E7CBCB] bg-white px-3.5 py-2.5 text-sm font-bold text-[#2B171A] focus:border-brand focus:outline-none"
                    >
                      <option value="">
                        {lang === 'ar' ? '— اختر ورشة أو تدريباً —' : '— Select workshop —'}
                      </option>
                      {workshops.map((w) => (
                        <option key={w.id} value={w.id}>
                          {lang === 'ar' ? w.title_ar : w.title_en || w.title_ar}
                          {w.date ? ` — ${w.date}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-2xl bg-[#FDF6F6] border border-[#ECCACA] p-3.5 space-y-2.5">
                    <div className="text-xs font-extrabold text-[#4B2328]">
                      {lang === 'ar' ? 'طريقة التطبيق على المحددين:' : 'Assignment Mode:'}
                    </div>
                    <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="bulkMode"
                        checked={bulkReplaceExisting}
                        onChange={() => setBulkReplaceExisting(true)}
                        className="mt-0.5 accent-[#722731]"
                      />
                      <div>
                        <div className="font-bold text-[#2B171A]">
                          {lang === 'ar'
                            ? 'تعيين / تغيير الورشة للمحددين (استبدال الورشة السابقة إن وجدت)'
                            : 'Assign / Replace current workshop for selected'}
                        </div>
                        <div className="text-[11px] text-[#7D5A5F]">
                          {lang === 'ar'
                            ? 'مناسب لنقل المجموعة إلى ورشة أخرى أو تعيين ورشة أساسية موحدة'
                            : 'Best for moving a group to another workshop or setting one primary workshop'}
                        </div>
                      </div>
                    </label>
                    <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="bulkMode"
                        checked={!bulkReplaceExisting}
                        onChange={() => setBulkReplaceExisting(false)}
                        className="mt-0.5 accent-[#722731]"
                      />
                      <div>
                        <div className="font-bold text-[#2B171A]">
                          {lang === 'ar'
                            ? 'إضافة للورشة مع الاحتفاظ بالورش السابقة'
                            : 'Add workshop while keeping previous links'}
                        </div>
                        <div className="text-[11px] text-[#7D5A5F]">
                          {lang === 'ar'
                            ? 'مناسب عندما يحضر نفس المشارك أكثر من ورشة وتريد الاحتفاظ بسجله السابق'
                            : 'Useful when participants attend multiple workshops'}
                        </div>
                      </div>
                    </label>
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#F5E1E0]">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#ECCACA] text-sm font-bold text-[#5A353A] cursor-pointer"
                >
                  {t('cancel')}
                </button>
                {workshops.length > 0 && (
                  <button
                    type="submit"
                    disabled={bulkBusy || !bulkWorkshopId}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-brand bg-brand-hover text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Presentation className="w-4 h-4" />
                    <span>
                      {bulkBusy
                        ? t('loading')
                        : lang === 'ar'
                        ? `تأكيد التعيين (${selectedPIds.length})`
                        : `Confirm Assign (${selectedPIds.length})`}
                    </span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
