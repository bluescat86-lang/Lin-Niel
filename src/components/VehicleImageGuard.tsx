import React, { useEffect, useState } from 'react';
import { Camera, ExternalLink, ShieldAlert, Upload } from 'lucide-react';
import type { ImageAngle, VehicleImageAsset } from '../types';

export const ANGLE_META: Array<{ angle: ImageAngle; label: string; shortLabel: string }> = [
  { angle: 'front', label: '車頭外觀', shortLabel: '車頭' },
  { angle: 'rear', label: '車尾外觀', shortLabel: '車尾' },
  { angle: 'side', label: '車側線條', shortLabel: '側面' },
  { angle: 'interior', label: '車室內裝', shortLabel: '內裝' },
  { angle: 'cockpit', label: '駕駛座艙', shortLabel: '座艙' },
];

export function createDefaultAngleImages(params: {
  model: string;
  modelYear: string;
  generation: string;
  trimName?: string;
  sourceUrl?: string;
}): VehicleImageAsset[] {
  return ANGLE_META.map((item) => ({
    angle: item.angle,
    label: item.label,
    url: '',
    brand: 'TOYOTA',
    model: params.model,
    modelYear: params.modelYear,
    generation: params.generation,
    trimName: params.trimName || '台灣原廠標準外觀',
    sourceLabel: '台灣 Toyota 原廠授權圖資待上傳',
    sourceUrl: params.sourceUrl || 'https://www.toyota.com.tw/',
    verified: false,
    uploadedAt: '',
  }));
}

interface VehicleImageGuardProps {
  asset?: VehicleImageAsset;
  fallbackUrl?: string;
  fallbackVerified?: boolean;
  vehicleName: string;
  modelYear: string;
  generation: string;
  trimName?: string;
  angleLabel?: string;
  officialSourceUrl?: string;
  isAdmin?: boolean;
  onAdminAction?: () => void;
  compact?: boolean;
  className?: string;
}

export const VehicleImageGuard: React.FC<VehicleImageGuardProps> = ({
  asset,
  fallbackUrl,
  fallbackVerified,
  vehicleName,
  modelYear,
  generation,
  trimName,
  angleLabel = '車頭外觀',
  officialSourceUrl,
  isAdmin = false,
  onAdminAction,
  compact = false,
  className = '',
}) => {
  const activeUrl = (asset?.verified && asset.url) ? asset.url : (fallbackVerified && fallbackUrl ? fallbackUrl : '');
  const isVerified = Boolean(activeUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [activeUrl, vehicleName, trimName, angleLabel]);

  const boundBrand = asset?.brand || 'TOYOTA';
  const boundModel = asset?.model || vehicleName;
  const boundYear = asset?.modelYear || modelYear || '待原廠確認';
  const boundGen = asset?.generation || generation || '待原廠確認';
  const boundTrim = asset?.trimName || trimName || '台灣原廠規格';
  const boundSourceLabel = asset?.sourceLabel || '台灣 Toyota 官方網站 (toyota.com.tw)';
  const boundSourceUrl = asset?.sourceUrl || officialSourceUrl || 'https://www.toyota.com.tw/';

  if (isVerified && !failed) {
    return (
      <div className={`relative w-full h-full bg-zinc-950 overflow-hidden ${className}`}>
        <img
          src={activeUrl}
          alt={`${boundBrand} ${boundModel} ${boundTrim} ${angleLabel}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
        {!compact && (
          <div className="absolute top-3 left-3 max-w-[85%] px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur-sm border border-white/10 text-[10px] text-zinc-200 truncate">
            已核對原廠圖資 · {boundYear} · {boundTrim} · {angleLabel}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full bg-gradient-to-br from-[#14161A] via-[#0E1013] to-[#08090B] text-zinc-200 flex flex-col justify-between p-4 sm:p-5 border-b border-zinc-800/80 overflow-hidden ${className}`}
    >
      {/* Subtle architectural grid accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200 truncate">
          <ShieldAlert className="w-3.5 h-3.5 text-[#EB0A1E] shrink-0" />
          <span className="truncate">原廠圖片待更新</span>
        </span>
        <span className="font-mono-nums text-[10px] text-zinc-400 shrink-0">
          {angleLabel}
        </span>
      </div>

      <div className="relative z-10 my-auto py-2 text-center space-y-1.5">
        <div className="w-9 h-9 rounded-xl bg-zinc-900/90 border border-zinc-700/80 flex items-center justify-center mx-auto">
          <Camera className="w-4 h-4 text-[#EB0A1E]" />
        </div>
        <p className="text-xs sm:text-sm font-bold tracking-tight text-white truncate">
          {boundBrand} {boundModel}
        </p>
        <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
          {boundYear} · {boundGen} · {boundTrim}
        </p>
        {!compact && (
          <p className="text-[10px] text-zinc-500 max-w-xs mx-auto leading-relaxed">
            為遵守防錯規範，未使用 AI 模擬圖或海外／舊世代照片替代，待管理員上傳授權原廠實車圖後顯示。
          </p>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[10px] text-zinc-400">
        <a
          href={boundSourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-zinc-300 hover:text-white underline truncate"
        >
          <span className="truncate">{boundSourceLabel}</span>
          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
        </a>
        {isAdmin && onAdminAction && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAdminAction();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#EB0A1E] text-white font-semibold shrink-0 hover:bg-[#c80819]"
          >
            <Upload className="w-2.5 h-2.5" />
            <span>上傳核對圖片</span>
          </button>
        )}
      </div>
    </div>
  );
};
