export type Language = 'ar' | 'en';
export type TemplateLayout = 'classic' | 'modern' | 'distinction';
export type TemplateLanguage = 'ar' | 'en' | 'bilingual';
export type TemplateOrientation = 'landscape' | 'portrait';
export const TEMPLATE_FONTS = [
  'Cairo',
  'Tajawal',
  'Amiri',
  'Almarai',
  'Changa',
  'El Messiri',
  'IBM Plex Sans Arabic',
  'Mada',
  'Noto Kufi Arabic',
  'Noto Naskh Arabic',
] as const;
export type TemplateFont = (typeof TEMPLATE_FONTS)[number];
export type WorkshopMode = 'in_person' | 'online' | 'hybrid';
export type CertificateStatus = 'active' | 'revoked';

export type CertificateType = 'trainer' | 'participant' | 'contributor';
export type RecipientGender = 'female' | 'male';
export type BorderStyle =
  | 'royal_double'
  | 'classic_ornate'
  | 'clean_ribbon'
  | 'geometric_gold'
  | 'soft_arch';
export type BgStyle = 'soft_blush_white' | 'pure_white_blush_frame' | 'blush_gradient';
export type LogoPosition = 'top_center' | 'top_start' | 'top_end';
export type ElementSpacing = 'compact' | 'balanced' | 'spacious';

export const CONTRIBUTOR_ROLES = [
  { id: 'facilitator', female: 'ميسّرة', male: 'ميسّر', en: 'Facilitator' },
  { id: 'designer', female: 'مصممة', male: 'مصمم', en: 'Designer' },
  { id: 'coordinator', female: 'منسقة', male: 'منسق', en: 'Coordinator' },
  { id: 'media', female: 'مسؤولة إعلام وتسويق', male: 'مسؤول إعلام وتسويق', en: 'Media & Marketing Lead' },
  { id: 'documentation', female: 'مسؤولة توثيق', male: 'مسؤول توثيق', en: 'Documentation Lead' },
  { id: 'organizing', female: 'مسؤولة تنظيم', male: 'مسؤول تنظيم', en: 'Event Organizer' },
  { id: 'volunteer', female: 'متطوعة', male: 'متطوع', en: 'Volunteer' },
  { id: 'team_member', female: 'عضو فريق العمل', male: 'عضو فريق العمل', en: 'Team Member' },
] as const;

export const CERTIFICATE_TYPE_LABELS: Record<
  CertificateType,
  { ar: string; en: string; shortAr: string; shortEn: string }
> = {
  trainer: {
    ar: 'شهادة شكر وتقدير للمدربين والمدربات',
    en: 'Trainer Appreciation Certificate',
    shortAr: 'مدرب / مدربة',
    shortEn: 'Trainer',
  },
  participant: {
    ar: 'شهادة حضور للمشاركين والمشاركات',
    en: 'Participant Attendance Certificate',
    shortAr: 'مشارك / مشاركة',
    shortEn: 'Participant',
  },
  contributor: {
    ar: 'شهادة شكر وتقدير للمساهمين وفريق العمل',
    en: 'Contributor & Team Appreciation Certificate',
    shortAr: 'مساهم / فريق العمل',
    shortEn: 'Contributor / Team',
  },
};

export interface MasterTemplate {
  id: number;
  organization_id: number;
  primary_color: string;
  secondary_color: string;
  background_color: string;
  accent_color: string;
  text_color: string;
  border_style: BorderStyle;
  bg_style: BgStyle;
  font_family: TemplateFont;
  logo_url: string;
  logo_position: LogoPosition;
  signature_url: string;
  seal_url: string;
  signer_name_ar: string;
  signer_name_en: string;
  signer_title_ar: string;
  signer_title_en: string;
  show_signer: number;
  signer_name_size: number;
  signer_title_size: number;
  element_spacing: ElementSpacing;
  header_offset_y: number;
  title_offset_y: number;
  intro_offset_y: number;
  name_offset_y: number;
  body_offset_y: number;
  metadata_offset_y: number;
  signer_offset_y: number;
  workshop_chip_color: string;
  hours_chip_color: string;
  date_chip_color: string;
  workshop_chip_scale: number;
  hours_chip_scale: number;
  date_chip_scale: number;
  workshop_chip_offset_y: number;
  hours_chip_offset_y: number;
  date_chip_offset_y: number;
  title_size: number;
  name_size: number;
  body_size: number;
  intro_size: number;
  show_qr: number;
  show_code: number;
  show_seal: number;
  show_border_pattern: number;
  updated_at: string;
}

export interface CertificateTypeConfig {
  id: number;
  organization_id: number;
  cert_type: CertificateType;
  label_ar: string;
  label_en: string;
  title_ar: string;
  title_en: string;
  intro_ar: string;
  intro_en: string;
  body_male_ar: string;
  body_female_ar: string;
  body_en: string;
  show_hours: number;
  updated_at: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: 'super_admin' | 'admin' | 'issuer';
  created_at: string;
}

export interface Organization {
  id: number;
  name_ar: string;
  name_en: string;
  slug: string;
  code_prefix: string;
  description_ar: string;
  description_en: string;
  primary_color: string;
  secondary_color: string;
  background_color: string;
  accent_color: string;
  logo_url: string;
  signature_url: string;
  signer_name_ar: string;
  signer_name_en: string;
  signer_title_ar: string;
  signer_title_en: string;
  website: string;
  email: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export interface CertificateTemplate {
  id: number;
  organization_id: number;
  name_ar: string;
  name_en: string;
  layout: TemplateLayout;
  language: TemplateLanguage;
  orientation: TemplateOrientation;
  font_family: TemplateFont;
  primary_color: string;
  secondary_color: string;
  background_color: string;
  accent_color: string;
  text_color: string;
  title_ar: string;
  title_en: string;
  subtitle_ar: string;
  subtitle_en: string;
  body_ar: string;
  body_en: string;
  footer_ar: string;
  footer_en: string;
  signer_name_ar: string;
  signer_name_en: string;
  signer_title_ar: string;
  signer_title_en: string;
  signer2_name_ar: string;
  signer2_name_en: string;
  signer2_title_ar: string;
  signer2_title_en: string;
  show_qr: number;
  show_code: number;
  show_hours: number;
  show_trainer: number;
  show_date: number;
  show_seal: number;
  show_border_pattern: number;
  logo_url: string;
  signature_url: string;
  background_image_url: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export interface Workshop {
  id: number;
  organization_id: number;
  title_ar: string;
  title_en: string;
  trainer_name_ar: string;
  trainer_name_en: string;
  date: string;
  end_date: string;
  hours: number;
  mode: WorkshopMode;
  location: string;
  description_ar: string;
  description_en: string;
  custom_body_female_ar?: string;
  custom_body_male_ar?: string;
  default_template_id: number | null;
  created_at: string;
  updated_at: string;
  certificates_count?: number;
  active_certificates_count?: number;
}

export interface Participant {
  id: number;
  organization_id: number;
  full_name_ar: string;
  full_name_en: string;
  email: string;
  phone: string;
  national_id: string;
  affiliation: string;
  notes: string;
  gender: RecipientGender;
  roles: CertificateType[];
  default_contributor_role: string;
  assigned_workshop_id: number | null;
  assigned_workshop_title_ar?: string;
  assigned_workshop_title_en?: string;
  assigned_workshops?: Array<{ id: number; title_ar: string; title_en: string }>;
  created_at: string;
  updated_at: string;
  certificates_count?: number;
}

export interface Certificate {
  id: number;
  certificate_code: string;
  organization_id: number;
  workshop_id: number;
  participant_id: number;
  template_id: number;
  cert_type: CertificateType;
  recipient_gender: RecipientGender;
  role_title: string;
  activity_title_ar: string;
  activity_title_en: string;
  activity_date: string;
  contribution_hours: number;
  replaces_certificate_id: number | null;
  status: CertificateStatus;
  issued_at: string;
  issued_by: string;
  custom_note: string;
  custom_body_ar?: string;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation_reason: string | null;
  download_count: number;
  created_at: string;
  // Joined fields
  participant_name_ar?: string;
  participant_name_en?: string;
  participant_email?: string;
  workshop_title_ar?: string;
  workshop_title_en?: string;
  trainer_name_ar?: string;
  trainer_name_en?: string;
  workshop_date?: string;
  workshop_hours?: number;
  template_name_ar?: string;
  template_name_en?: string;
  org_name_ar?: string;
  org_name_en?: string;
}

export interface AuditLog {
  id: number;
  organization_id: number | null;
  user_id: number | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary_ar: string;
  summary_en: string;
  details_json: string;
  ip_address: string;
  created_at: string;
}

export interface DashboardStats {
  totalCertificates: number;
  activeCertificates: number;
  revokedCertificates: number;
  issuedThisMonth: number;
  totalParticipants: number;
  totalWorkshops: number;
  totalTemplates: number;
  totalOrganizations: number;
  totalTrainingHours: number;
  byType?: {
    trainer: number;
    participant: number;
    contributor: number;
  };
  monthlyTrend: Array<{ month: string; count: number; revoked: number }>;
  topWorkshops: Array<{ id: number; title_ar: string; title_en: string; count: number; hours: number }>;
  recentCertificates: Certificate[];
  recentLogs: AuditLog[];
}

export interface CertificateRenderData {
  certificateCode: string;
  certType: CertificateType;
  recipientGender: RecipientGender;
  participantNameAr: string;
  participantNameEn: string;
  workshopTitleAr: string;
  workshopTitleEn: string;
  roleTitle?: string;
  trainerNameAr: string;
  trainerNameEn: string;
  workshopDate: string;
  hours: number;
  contributionHours?: number;
  issuedAt: string;
  verifyUrl: string;
  qrDataUrl?: string;
  orgNameAr: string;
  orgNameEn: string;
  orgLogoUrl?: string;
  orgSignatureUrl?: string;
  status?: CertificateStatus;
  customNote?: string;
  customBodyAr?: string;
}

export const CERTIFICATE_BODY_VARIABLES = [
  { token: '{{participant_name}}', labelAr: 'اسم المشاركة / المشارك', labelEn: 'Participant Name', types: ['participant', 'trainer', 'contributor'] },
  { token: '{{workshop_title}}', labelAr: 'اسم الورشة', labelEn: 'Workshop Title', types: ['participant', 'trainer'] },
  { token: '{{workshop_date}}', labelAr: 'تاريخ الورشة', labelEn: 'Workshop Date', types: ['participant', 'trainer', 'contributor'] },
  { token: '{{hours}}', labelAr: 'عدد الساعات', labelEn: 'Training Hours', types: ['participant', 'trainer'] },
  { token: '{{trainer_name}}', labelAr: 'اسم المدرب / المدربة', labelEn: 'Trainer Name', types: ['participant', 'trainer'] },
  { token: '{{role_title}}', labelAr: 'دور المساهمة', labelEn: 'Contributor Role', types: ['contributor'] },
  { token: '{{activity_title}}', labelAr: 'اسم النشاط', labelEn: 'Activity Name', types: ['contributor'] },
  { token: '{{organization_name}}', labelAr: 'اسم المبادرة', labelEn: 'Initiative Name', types: ['participant', 'trainer', 'contributor'] },
] as const;

export function getDefaultMasterTemplate(organizationId: number): Omit<MasterTemplate, 'id' | 'updated_at'> {
  return {
    organization_id: organizationId,
    primary_color: '#722731',
    secondary_color: '#F9E0DF',
    background_color: '#FFFFFF',
    accent_color: '#C89B3C',
    text_color: '#2B171A',
    border_style: 'royal_double',
    bg_style: 'soft_blush_white',
    font_family: 'Cairo',
    logo_url: '',
    logo_position: 'top_center',
    signature_url: '',
    seal_url: '',
    signer_name_ar: 'ماريا الآغا',
    signer_name_en: 'Maria Al-Agha',
    signer_title_ar: 'مؤسسة المبادرة (Founder)',
    signer_title_en: 'Founder',
    show_signer: 1,
    signer_name_size: 29,
    signer_title_size: 12,
    element_spacing: 'balanced',
    header_offset_y: 0,
    title_offset_y: 0,
    intro_offset_y: 0,
    name_offset_y: 0,
    body_offset_y: 0,
    metadata_offset_y: 0,
    signer_offset_y: 0,
    workshop_chip_color: '#F9E0DF',
    hours_chip_color: '#F9E0DF',
    date_chip_color: '#F9E0DF',
    workshop_chip_scale: 100,
    hours_chip_scale: 100,
    date_chip_scale: 100,
    workshop_chip_offset_y: 0,
    hours_chip_offset_y: 0,
    date_chip_offset_y: 0,
    title_size: 40,
    name_size: 38,
    body_size: 17,
    intro_size: 17,
    show_qr: 1,
    show_code: 1,
    show_seal: 1,
    show_border_pattern: 1,
  };
}

export function getDefaultTypeConfigs(
  organizationId: number
): Array<Omit<CertificateTypeConfig, 'id' | 'updated_at'>> {
  return [
    {
      organization_id: organizationId,
      cert_type: 'trainer',
      label_ar: 'شهادة شكر وتقدير للمدربين والمدربات',
      label_en: 'Trainer Appreciation Certificate',
      title_ar: 'شهادة شكر وتقدير',
      title_en: 'CERTIFICATE OF APPRECIATION',
      intro_ar: 'تتقدم مبادرة قلب المجتمع بجزيل الشكر والتقدير إلى',
      intro_en: 'Heart of the Community Initiative extends its sincere appreciation to',
      body_male_ar:
        'تقديرًا لجهوده المتميزة ومساهمته القيّمة في تقديم ورشة {{workshop_title}} وما قدمه من معرفة وخبرات أسهمت في تطوير مهارات المشاركين وإثراء تجربتهم التدريبية.',
      body_female_ar:
        'تقديرًا لجهودها المتميزة ومساهمتها القيّمة في تقديم ورشة {{workshop_title}} وما قدمته من معرفة وخبرات أسهمت في تطوير مهارات المشاركين وإثراء تجربتهم التدريبية.',
      body_en:
        'In recognition of their outstanding efforts and valuable contribution in delivering the workshop {{workshop_title}}, enriching participants with knowledge and practical expertise.',
      show_hours: 1,
    },
    {
      organization_id: organizationId,
      cert_type: 'participant',
      label_ar: 'شهادة حضور للمشاركين والمشاركات',
      label_en: 'Participant Attendance Certificate',
      title_ar: 'شهادة حضور',
      title_en: 'CERTIFICATE OF ATTENDANCE',
      intro_ar: 'تشهد مبادرة قلب المجتمع بأن',
      intro_en: 'Heart of the Community Initiative certifies that',
      body_male_ar:
        'قد حضر ورشة {{workshop_title}} والتي هدفت إلى تنمية المهارات وتعزيز المعرفة في مجال الورشة، بواقع {{hours}}.',
      body_female_ar:
        'قد حضرت ورشة {{workshop_title}} والتي هدفت إلى تنمية المهارات وتعزيز المعرفة في مجال الورشة، بواقع {{hours}}.',
      body_en:
        'has attended the workshop {{workshop_title}}, aimed at developing skills and strengthening knowledge, totaling {{hours}}.',
      show_hours: 1,
    },
    {
      organization_id: organizationId,
      cert_type: 'contributor',
      label_ar: 'شهادة شكر وتقدير للمساهمين وفريق العمل',
      label_en: 'Contributor & Team Appreciation Certificate',
      title_ar: 'شهادة شكر وتقدير',
      title_en: 'CERTIFICATE OF APPRECIATION',
      intro_ar: 'تتقدم مبادرة قلب المجتمع بجزيل الشكر والتقدير إلى',
      intro_en: 'Heart of the Community Initiative extends its sincere appreciation to',
      body_male_ar:
        'تقديرًا لجهوده القيّمة ومساهمته الفاعلة بصفة {{role_title}} في دعم وتنفيذ أنشطة {{activity_title}}، وما قدمه من عطاء وتعاون كان له أثر إيجابي في إنجاح أنشطتها وتحقيق أهدافها.',
      body_female_ar:
        'تقديرًا لجهودها القيّمة ومساهمتها الفاعلة بصفة {{role_title}} في دعم وتنفيذ أنشطة {{activity_title}}، وما قدمته من عطاء وتعاون كان له أثر إيجابي في إنجاح أنشطتها وتحقيق أهدافها.',
      body_en:
        'In appreciation of their valuable contribution as {{role_title}} in supporting and executing {{activity_title}}, making a positive impact toward achieving the initiative’s goals.',
      show_hours: 0,
    },
  ];
}
