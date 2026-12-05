import type {
  CertificateRenderData,
  CertificateTypeConfig,
  MasterTemplate,
} from './types.js';

function escapeHtml(str: string | number | null | undefined): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatArabicHours(hours: number, isContribution = false): string {
  const num = Number(hours) || 0;
  if (isContribution) {
    if (num === 1) return 'ساعة مساهمة واحدة';
    if (num === 2) return 'ساعتي مساهمة';
    if (num >= 3 && num <= 10) return `${num} ساعات مساهمة`;
    return `${num} ساعة مساهمة`;
  }
  if (num === 1) return 'ساعة تدريبية واحدة';
  if (num === 2) return 'ساعتين تدريبيتين';
  if (num >= 3 && num <= 10) return `${num} ساعات تدريبية`;
  return `${num} ساعة تدريبية`;
}

export function formatDateDisplay(dateStr: string, lang: 'ar' | 'en' = 'ar'): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(d);
  } catch {
    return dateStr;
  }
}

function defaultHeartCommunityEmblemSvg(primary: string, secondary: string): string {
  return `
    <svg width="70" height="70" viewBox="0 0 70 70" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="35" cy="35" r="33" fill="${secondary}" stroke="${primary}" stroke-width="2.5"/>
      <circle cx="35" cy="35" r="27" stroke="${primary}" stroke-width="1" stroke-dasharray="3 3" opacity="0.5"/>
      <path d="M35 49.5C35 49.5 19.5 40.3 19.5 29C19.5 23.8 23.5 19.8 28.5 19.8C31.5 19.8 33.9 21.4 35 23.7C36.1 21.4 38.5 19.8 41.5 19.8C46.5 19.8 50.5 23.8 50.5 29C50.5 40.3 35 49.5 35 49.5Z" fill="${primary}"/>
      <circle cx="35" cy="31.5" r="4.6" fill="${secondary}"/>
      <path d="M28 39.2C29.8 37 32.3 35.8 35 35.8C37.7 35.8 40.2 37 42 39.2" stroke="${secondary}" stroke-width="2.3" stroke-linecap="round"/>
    </svg>
  `;
}

function cornerOrnamentSvg(primary: string, secondary: string, accent: string, flipX = false, flipY = false): string {
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  return `
    <svg width="86" height="86" viewBox="0 0 86 86" fill="none" style="transform:scale(${sx},${sy});display:block;">
      <path d="M6 80V22C6 13.2 13.2 6 22 6H80" stroke="${primary}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M15 72V28C15 20.8 20.8 15 28 15H72" stroke="${primary}" stroke-width="1.2" opacity="0.5" stroke-linecap="round"/>
      <path d="M22 64V34C22 27.4 27.4 22 34 22H64" stroke="${accent}" stroke-width="1" opacity="0.65" stroke-linecap="round"/>
      <circle cx="15" cy="15" r="5" fill="${primary}"/>
      <circle cx="15" cy="15" r="2.2" fill="${secondary}"/>
      <circle cx="29" cy="15" r="2" fill="${primary}" opacity="0.7"/>
      <circle cx="15" cy="29" r="2" fill="${primary}" opacity="0.7"/>
    </svg>
  `;
}

function defaultSealSvg(primary: string, secondary: string, accent: string, orgNameAr: string): string {
  const shortLabel = orgNameAr.includes('قلب المجتمع') ? 'قلب المجتمع' : orgNameAr.slice(0, 12);
  return `
    <svg width="96" height="96" viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="48" cy="48" r="44" fill="${secondary}" stroke="${primary}" stroke-width="2.4"/>
      <circle cx="48" cy="48" r="38" stroke="${primary}" stroke-width="1" stroke-dasharray="3.5 2.5" opacity="0.7"/>
      <circle cx="48" cy="48" r="31" fill="#FFFFFF" stroke="${accent}" stroke-width="1.1"/>
      <path d="M48 39C48 39 38.5 33.4 38.5 26.8C38.5 23.7 40.9 21.3 43.9 21.3C45.7 21.3 47.2 22.2 48 23.6C48.8 22.2 50.3 21.3 52.1 21.3C55.1 21.3 57.5 23.7 57.5 26.8C57.5 33.4 48 39 48 39Z" fill="${primary}"/>
      <text x="48" y="54" text-anchor="middle" fill="${primary}" font-size="10" font-weight="800">${escapeHtml(shortLabel)}</text>
      <text x="48" y="67" text-anchor="middle" fill="${primary}" font-size="7.5" font-weight="700" opacity="0.82">ختم رسمي معتمد</text>
    </svg>
  `;
}

export interface RenderOptions {
  embeddedFontCss?: string;
  assetBaseUrl?: string;
  forPdf?: boolean;
}

function resolveAsset(url: string | undefined, baseUrl?: string): string {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (baseUrl) {
    return `${baseUrl.replace(/\/$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return url;
}

function interpolateBodyText(
  rawTemplate: string,
  data: CertificateRenderData,
  primary: string,
  secondary: string
): string {
  const workshopName = data.workshopTitleAr || data.workshopTitleEn || 'مبادرة قلب المجتمع';
  const activityName = data.workshopTitleAr || data.orgNameAr || 'مبادرة قلب المجتمع';
  const roleTitle = data.roleTitle || (data.recipientGender === 'male' ? 'عضو فريق العمل' : 'عضو فريق العمل');
  const hoursStr = formatArabicHours(data.hours, false);
  const contribHoursStr = formatArabicHours(data.contributionHours || 0, true);
  const dateStr = formatDateDisplay(data.workshopDate, 'ar');

  const highlight = (text: string) =>
    `<span style="color:${primary};font-weight:800;">«${escapeHtml(text)}»</span>`;
  const roleHighlight = (text: string) =>
    `<span style="color:${primary};font-weight:800;background:${secondary};padding:1px 10px;border-radius:999px;display:inline-block;">${escapeHtml(text)}</span>`;
  const participantDisplay = `<strong style="color:${primary};">${escapeHtml(
    data.participantNameAr || data.participantNameEn
  )}</strong>`;

  return escapeHtml(rawTemplate)
    .replace(/\{\{(?:participant_name|اسم_المشاركة|اسم_المشارك)\}\}/g, participantDisplay)
    .replace(/\{\{(?:workshop_title|اسم_الورشة)\}\}/g, highlight(workshopName))
    .replace(/\{\{(?:activity_title|اسم_النشاط)\}\}/g, highlight(activityName))
    .replace(/\{\{(?:role_title|الدور)\}\}/g, roleHighlight(roleTitle))
    .replace(/\{\{(?:trainer_name|اسم_المدرب|اسم_المدربة)\}\}/g, escapeHtml(data.trainerNameAr || data.trainerNameEn))
    .replace(/\{\{(?:workshop_date|تاريخ_الورشة)\}\}/g, `<strong style="color:${primary};">${escapeHtml(dateStr)}</strong>`)
    .replace(/\{\{(?:hours|عدد_الساعات)\}\}/g, `<strong style="color:${primary};">${escapeHtml(hoursStr)}</strong>`)
    .replace(
      /\{\{(?:contribution_hours|ساعات_المساهمة)\}\}/g,
      `<strong style="color:${primary};">${escapeHtml(contribHoursStr)}</strong>`
    )
    .replace(/\{\{(?:certificate_code|رقم_الشهادة)\}\}/g, escapeHtml(data.certificateCode))
    .replace(/\{\{(?:organization_name|اسم_المبادرة)\}\}/g, escapeHtml(data.orgNameAr || 'مبادرة قلب المجتمع'))
    .replace(/\r?\n/g, '<br />');
}

/**
 * UNIFIED MASTER TEMPLATE RENDERER
 * One design, one identity (#722731 Burgundy + #F9E0DF Baby Pink + #FFFFFF White),
 * three certificate types (trainer, participant, contributor).
 * Strictly A4 Landscape (1122x794).
 */
export function renderUnifiedCertificateInnerHtml(
  master: MasterTemplate,
  typeConfig: CertificateTypeConfig,
  data: CertificateRenderData,
  options: RenderOptions = {}
): string {
  const width = 1122;
  const height = 794;

  const primary = master.primary_color || '#722731';
  const secondary = master.secondary_color || '#F9E0DF';
  const bg = master.background_color || '#FFFFFF';
  const accent = master.accent_color || '#C89B3C';
  const textColor = master.text_color || '#2B171A';
  const font = master.font_family || 'Cairo';

  const titleSize = Math.min(52, Math.max(28, Number(master.title_size) || 40));
  const nameSize = Math.min(50, Math.max(26, Number(master.name_size) || 38));
  const bodySize = Math.min(22, Math.max(13, Number(master.body_size) || 17));
  const introSize = Math.min(36, Math.max(13, Number(master.intro_size) || 17));
  const signerNameSize = Math.min(48, Math.max(18, Number(master.signer_name_size) || 29));
  const signerTitleSize = Math.min(24, Math.max(10, Number(master.signer_title_size) || 12));
  const verticalOffset = (value: number) => Math.min(120, Math.max(-120, Number(value) || 0));
  const headerOffsetY = verticalOffset(master.header_offset_y);
  const titleOffsetY = verticalOffset(master.title_offset_y);
  const introOffsetY = verticalOffset(master.intro_offset_y);
  const nameOffsetY = verticalOffset(master.name_offset_y);
  const bodyOffsetY = verticalOffset(master.body_offset_y);
  const metadataOffsetY = verticalOffset(master.metadata_offset_y);
  const signerOffsetY = verticalOffset(master.signer_offset_y);
  const chipScale = (value: number) => Math.min(160, Math.max(70, Number(value) || 100));
  const chipStyles = {
    workshop: {
      background: master.workshop_chip_color || secondary,
      scale: chipScale(master.workshop_chip_scale),
      offsetY: verticalOffset(master.workshop_chip_offset_y),
    },
    hours: {
      background: master.hours_chip_color || secondary,
      scale: chipScale(master.hours_chip_scale),
      offsetY: verticalOffset(master.hours_chip_offset_y),
    },
    date: {
      background: master.date_chip_color || secondary,
      scale: chipScale(master.date_chip_scale),
      offsetY: verticalOffset(master.date_chip_offset_y),
    },
    other: { background: secondary, scale: 100, offsetY: 0 },
  };

  const spacingMap = {
    compact: { outerPad: '20px', innerPad: '32px 68px 34px', gap: '10px' },
    balanced: { outerPad: '24px', innerPad: '40px 76px 38px', gap: '14px' },
    spacious: { outerPad: '28px', innerPad: '46px 82px 42px', gap: '16px' },
  } as const;
  const sp = spacingMap[master.element_spacing] || spacingMap.balanced;

  const sigSrc = resolveAsset(master.signature_url || data.orgSignatureUrl, options.assetBaseUrl);
  const sealSrc = resolveAsset(master.seal_url, options.assetBaseUrl);

  const sealHtml = master.show_seal
    ? sealSrc
      ? `<img src="${escapeHtml(sealSrc)}" alt="Seal" style="max-height:92px;max-width:92px;object-fit:contain;display:block;" />`
      : defaultSealSvg(primary, secondary, accent, data.orgNameAr || 'مبادرة قلب المجتمع')
    : '';

  // Background styles (strictly Baby Pink #F9E0DF + White #FFFFFF)
  let outerBgCss = `background: linear-gradient(145deg, ${secondary} 0%, #FDF3F2 42%, ${secondary} 100%);`;
  let innerBgCss = `background: ${bg};`;
  if (master.bg_style === 'pure_white_blush_frame') {
    outerBgCss = `background: ${secondary};`;
    innerBgCss = `background: ${bg};`;
  } else if (master.bg_style === 'blush_gradient') {
    outerBgCss = `background: ${secondary};`;
    innerBgCss = `background: radial-gradient(circle at 50% 35%, ${bg} 35%, #FFF7F7 80%, ${secondary}99 100%);`;
  }

  const patternOverlay = master.show_border_pattern
    ? `background-image: radial-gradient(${primary}12 1.2px, transparent 1.2px); background-size: 26px 26px;`
    : '';

  // Border framing styles (strictly Burgundy #722731 + Baby Pink #F9E0DF + optional subtle gold hairline)
  const outerBorderCss =
    master.border_style === 'clean_ribbon'
      ? `border: 3px solid ${primary}; border-radius: 14px;`
      : master.border_style === 'classic_ornate'
      ? `border: 5px double ${primary}; border-radius: 10px;`
      : master.border_style === 'geometric_gold'
      ? `border: 2px solid ${accent}; border-radius: 8px; box-shadow: inset 0 0 0 6px ${bg}, inset 0 0 0 8px ${accent};`
      : master.border_style === 'soft_arch'
      ? `border: 4px double ${primary}; border-radius: 140px 140px 18px 18px / 64px 64px 18px 18px; box-shadow: inset 0 0 0 6px ${secondary};`
      : `border: 4px solid ${primary}; border-radius: 12px; box-shadow: inset 0 0 0 6px ${secondary}, inset 0 0 0 8px ${primary}66;`;

  // Header layout depending on logo_position
  const headerAlign =
    master.logo_position === 'top_start'
      ? 'flex-direction:row;justify-content:flex-start;text-align:start;gap:18px;'
      : master.logo_position === 'top_end'
      ? 'flex-direction:row-reverse;justify-content:flex-start;text-align:end;gap:18px;'
      : 'flex-direction:column;justify-content:center;text-align:center;gap:6px;';

  // Choose gender-appropriate Arabic body (respecting per-workshop / per-certificate custom text)
  const rawBodyAr =
    (data.customBodyAr && data.customBodyAr.trim()) ||
    (data.recipientGender === 'male'
      ? typeConfig.body_male_ar || typeConfig.body_female_ar
      : typeConfig.body_female_ar || typeConfig.body_male_ar);

  const renderedBodyAr = interpolateBodyText(rawBodyAr, data, primary, secondary);
  const recipientName = data.participantNameAr || data.participantNameEn;

  // Build metadata chips cleanly per certificate type
  const chips: Array<{ label: string; value: string; type: keyof typeof chipStyles }> = [];
  const formattedDate = formatDateDisplay(data.workshopDate || data.issuedAt, 'ar');

  if (data.certType === 'trainer') {
    if (data.workshopTitleAr) {
      chips.push({ label: 'الورشة', value: data.workshopTitleAr, type: 'workshop' });
    }
    if (typeConfig.show_hours && data.hours > 0) {
      chips.push({ label: 'الساعات التدريبية', value: formatArabicHours(data.hours, false), type: 'hours' });
    }
    if (formattedDate) {
      chips.push({ label: 'تاريخ الورشة', value: formattedDate, type: 'date' });
    }
  } else if (data.certType === 'participant') {
    if (data.workshopTitleAr) {
      chips.push({ label: 'الورشة', value: data.workshopTitleAr, type: 'workshop' });
    }
    if (typeConfig.show_hours && data.hours > 0) {
      chips.push({ label: 'عدد الساعات', value: formatArabicHours(data.hours, false), type: 'hours' });
    }
    if (formattedDate) {
      chips.push({ label: 'تاريخ الورشة', value: formattedDate, type: 'date' });
    }
  } else {
    // contributor: Role + Activity + Date + ONLY contribution hours if explicitly recorded (> 0)
    if (data.roleTitle) {
      chips.push({ label: 'الدور', value: data.roleTitle, type: 'other' });
    }
    if (data.workshopTitleAr) {
      chips.push({ label: 'النشاط / المبادرة', value: data.workshopTitleAr, type: 'workshop' });
    }
    if (formattedDate) {
      chips.push({ label: 'تاريخ المساهمة', value: formattedDate, type: 'date' });
    }
    if (data.contributionHours && data.contributionHours > 0) {
      chips.push({
        label: 'ساعات المساهمة',
        value: formatArabicHours(data.contributionHours, true),
        type: 'hours',
      });
    }
  }

  const chipsHtml =
    chips.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:14px;transform:translateY(${metadataOffsetY}px);">
          ${chips
            .map((c) => {
              const style = chipStyles[c.type];
              return `
              <div style="display:inline-flex;align-items:center;gap:${6 * style.scale / 100}px;background:${style.background};color:${primary};padding:${6 * style.scale / 100}px ${15 * style.scale / 100}px;border-radius:999px;font-size:${12.5 * style.scale / 100}px;font-weight:700;border:1px solid ${primary}2E;max-width:${340 * style.scale / 100}px;transform:translateY(${style.offsetY}px);">
                <span style="opacity:0.78;font-weight:600;white-space:nowrap;">${escapeHtml(c.label)}:</span>
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(c.value)}</span>
              </div>
            `;
            })
            .join('')}
        </div>`
      : '';

  // Subtle ribbon top band for clean_ribbon style
  const topRibbonHtml =
    master.border_style === 'clean_ribbon'
      ? `<div style="position:absolute;top:0;left:0;right:0;height:14px;background:linear-gradient(90deg, ${primary} 0%, #8C3340 50%, ${primary} 100%);border-bottom:2px solid ${accent}88;"></div>`
      : '';

  const cornersHtml =
    master.border_style !== 'clean_ribbon' && master.border_style !== 'soft_arch'
      ? `
        <div style="position:absolute;top:14px;left:14px;pointer-events:none;z-index:3;">${cornerOrnamentSvg(primary, secondary, accent, false, false)}</div>
        <div style="position:absolute;top:14px;right:14px;pointer-events:none;z-index:3;">${cornerOrnamentSvg(primary, secondary, accent, true, false)}</div>
        <div style="position:absolute;bottom:14px;left:14px;pointer-events:none;z-index:3;">${cornerOrnamentSvg(primary, secondary, accent, false, true)}</div>
        <div style="position:absolute;bottom:14px;right:14px;pointer-events:none;z-index:3;">${cornerOrnamentSvg(primary, secondary, accent, true, true)}</div>
      `
      : '';

  const revokedOverlay =
    data.status === 'revoked'
      ? `
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:50;background:rgba(255,255,255,0.28);">
          <div style="border:6px solid #722731;color:#722731;font-size:50px;font-weight:900;padding:12px 44px;border-radius:16px;transform:rotate(-20deg);opacity:0.86;background:rgba(249,224,223,0.92);letter-spacing:2px;">
            شهادة ملغاة — REVOKED
          </div>
        </div>
      `
      : '';

  const qrBlock = master.show_qr
    ? `
      <div style="display:flex;flex-direction:column;align-items:center;gap:5px;min-width:130px;">
        <div style="background:#FFFFFF;padding:6px;border-radius:12px;border:1.5px solid ${primary}38;box-shadow:0 3px 10px rgba(114,39,49,0.08);">
          ${
            data.qrDataUrl
              ? `<img src="${data.qrDataUrl}" alt="QR Verification" style="width:74px;height:74px;display:block;" />`
              : `<div style="width:74px;height:74px;display:flex;align-items:center;justify-content:center;background:${secondary};color:${primary};font-size:10px;font-weight:800;border-radius:6px;">QR VERIFY</div>`
          }
        </div>
        ${
          master.show_code
            ? `<div style="font-family:monospace;font-size:10.5px;font-weight:800;color:${primary};letter-spacing:0.7px;direction:ltr;background:${secondary};padding:2px 9px;border-radius:999px;">${escapeHtml(data.certificateCode)}</div>`
            : ''
        }
      </div>
    `
    : master.show_code
    ? `<div style="min-width:130px;text-align:center;">
        <div style="font-size:10px;color:${textColor}99;margin-bottom:3px;">رقم الشهادة</div>
        <div style="font-family:monospace;font-size:11.5px;font-weight:800;color:${primary};background:${secondary};padding:5px 12px;border-radius:999px;direction:ltr;">${escapeHtml(data.certificateCode)}</div>
      </div>`
    : '<div style="min-width:130px;"></div>';

  const signerNameDisplay = master.signer_name_ar?.trim() || '';
  const signerTitleDisplay = master.signer_title_ar?.trim() || '';
  const signerMarkup = sigSrc
    ? `<img src="${escapeHtml(sigSrc)}" alt="Signature" style="max-height:48px;max-width:175px;object-fit:contain;" />`
    : signerNameDisplay
    ? `
      <div style="font-family:'Amiri',serif;font-style:italic;font-weight:700;font-size:${signerNameSize}px;line-height:1.15;color:${primary};transform:rotate(-3deg);letter-spacing:0.3px;">
        ${escapeHtml(signerNameDisplay)}
      </div>
      <svg width="142" height="10" viewBox="0 0 142 10" fill="none" style="margin-top:-2px;display:block;">
        <path d="M8 7.5C36 2.5 98 1.5 134 5.5" stroke="${primary}" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/>
        <path d="M28 8.5C58 5.2 92 5 118 7.2" stroke="${accent}" stroke-width="1" stroke-linecap="round" opacity="0.75"/>
      </svg>
    `
    : '';
  const signerTitleMarkup = signerTitleDisplay
    ? `<div style="font-size:${signerTitleSize}px;color:${primary}CC;font-weight:700;margin-top:2px;">${escapeHtml(signerTitleDisplay)}</div>`
    : '';

  const signatureBlock = master.show_signer && (signerMarkup || signerTitleMarkup)
    ? `
    <div style="text-align:center;min-width:225px;transform:translateY(${signerOffsetY}px);">
      <div style="min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;margin-bottom:4px;">
        ${signerMarkup}
      </div>
      <div style="width:195px;height:1.6px;background:linear-gradient(90deg, transparent, ${primary}, transparent);margin:2px auto 6px;"></div>
      ${signerTitleMarkup}
    </div>
  `
    : '';

  return `
    <div class="cert-canvas" dir="rtl" style="position:relative;width:${width}px;height:${height}px;${outerBgCss}color:${textColor};font-family:'${font}','Cairo','Tajawal',sans-serif;overflow:hidden;box-sizing:border-box;padding:${sp.outerPad};">
      ${revokedOverlay}

      <!-- Master Framed Sheet -->
      <div style="position:relative;width:100%;height:100%;${innerBgCss}${outerBorderCss}${patternOverlay}box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:${sp.innerPad};">
        ${topRibbonHtml}
        ${cornersHtml}

        <!-- 1. HEADER: Initiative Name Only (Logo Removed & Balanced) -->
        <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4px;transform:translateY(${headerOffsetY}px);">
          <div style="font-size:21px;font-weight:800;color:${primary};line-height:1.3;">${escapeHtml(data.orgNameAr || 'مبادرة قلب المجتمع')}</div>
          <div style="font-size:11.5px;font-weight:700;color:${primary}A6;letter-spacing:2px;text-transform:uppercase;direction:ltr;">${escapeHtml(data.orgNameEn || 'HEART OF THE COMMUNITY INITIATIVE')}</div>
          <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-top:6px;">
            <span style="width:52px;height:1.5px;background:linear-gradient(90deg, ${primary}88, transparent);border-radius:99px;"></span>
            <span style="width:6px;height:6px;border-radius:50%;background:${primary};"></span>
            <span style="width:52px;height:1.5px;background:linear-gradient(270deg, ${primary}88, transparent);border-radius:99px;"></span>
          </div>
        </div>

        <!-- 2. CENTER: Title, Intro, Prominent Recipient Name, Body, Metadata -->
        <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:${sp.gap};padding:8px 0;">
          <!-- Title with ornamental lines -->
          <div style="display:flex;align-items:center;justify-content:center;gap:16px;transform:translateY(${titleOffsetY}px);">
            <span style="width:68px;height:2px;background:linear-gradient(90deg, ${primary}, transparent);border-radius:99px;"></span>
            <h1 style="margin:0;font-size:${titleSize}px;font-weight:800;color:${primary};line-height:1.2;">${escapeHtml(typeConfig.title_ar)}</h1>
            <span style="width:68px;height:2px;background:linear-gradient(270deg, ${primary}, transparent);border-radius:99px;"></span>
          </div>

          <!-- Intro line -->
          <div style="font-size:${introSize}px;font-weight:600;color:${textColor}CC;margin-top:2px;transform:translateY(${introOffsetY}px);">
            ${escapeHtml(typeConfig.intro_ar)}
          </div>

          <!-- Recipient Name (Most Prominent Visual Element) -->
          <div style="margin:4px 0 4px;transform:translateY(${nameOffsetY}px);">
            <div style="font-size:${nameSize}px;font-weight:800;color:${primary};line-height:1.28;padding:0 24px;">
              ${escapeHtml(recipientName)}
            </div>
            <div style="width:290px;height:3px;background:linear-gradient(90deg, transparent, ${secondary}, ${primary}, ${accent}, ${primary}, ${secondary}, transparent);margin:8px auto 0;border-radius:99px;"></div>
          </div>

          <!-- Tailored Arabic Body -->
          <p dir="rtl" style="margin:4px auto 0;max-width:820px;font-size:${bodySize}px;line-height:1.95;color:${textColor}EB;font-weight:500;direction:rtl;text-align:center;transform:translateY(${bodyOffsetY}px);">
            ${renderedBodyAr}
          </p>

          <!-- Clean Metadata Pills -->
          ${chipsHtml}
        </div>

        <!-- 3. FOOTER: Signature & QR Code (Clean & Uncluttered) -->
        <div style="position:relative;z-index:2;display:flex;align-items:flex-end;justify-content:space-between;gap:20px;padding:12px 26px 4px;border-top:1.5px solid ${secondary};">
          ${signatureBlock}

          ${qrBlock}
        </div>
      </div>
    </div>
  `;
}

export function renderUnifiedCertificateFullDocument(
  master: MasterTemplate,
  typeConfig: CertificateTypeConfig,
  data: CertificateRenderData,
  options: RenderOptions = {}
): string {
  const inner = renderUnifiedCertificateInnerHtml(master, typeConfig, data, options);
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>Certificate ${escapeHtml(data.certificateCode)}</title>
  <style>
    ${options.embeddedFontCss || ''}
    @page {
      size: A4 landscape;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 1122px;
      height: 794px;
      overflow: hidden;
      background: ${master.secondary_color || '#F9E0DF'};
    }
  </style>
</head>
<body>
  ${inner}
</body>
</html>`;
}
