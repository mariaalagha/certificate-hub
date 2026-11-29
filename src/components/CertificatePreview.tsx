import React, { useEffect, useMemo, useRef, useState } from 'react';
import { renderUnifiedCertificateInnerHtml } from '../../shared/certificateRenderer';
import type {
  CertificateRenderData,
  CertificateTypeConfig,
  MasterTemplate,
} from '../../shared/types';

interface CertificatePreviewProps {
  master: MasterTemplate;
  typeConfig: CertificateTypeConfig;
  data: CertificateRenderData;
  className?: string;
}

export const CertificatePreview: React.FC<CertificatePreviewProps> = ({
  master,
  typeConfig,
  data,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);

  const baseWidth = 1122;
  const baseHeight = 794;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const availableWidth = el.clientWidth;
      if (availableWidth > 0) {
        setScale(Math.min(1, availableWidth / baseWidth));
      }
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const html = useMemo(
    () => renderUnifiedCertificateInnerHtml(master, typeConfig, data),
    [master, typeConfig, data]
  );

  return (
    <div
      ref={containerRef}
      dir="ltr"
      className={`relative w-full overflow-hidden rounded-xl shadow-md border border-[#F0D6D5] bg-white ${className}`}
      style={{ height: Math.round(baseHeight * scale) }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: baseWidth,
          height: baseHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
};
