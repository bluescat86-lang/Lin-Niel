import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Loader2,
  MessageCircle,
  Phone,
  Search,
} from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import { auth } from '../lib/firebase';
import type { CrossBrandSpecItem, Vehicle } from '../types';

const COMPETITOR_BRANDS = [
  'Lexus',
  'Honda',
  'Mazda',
  'Mercedes-Benz',
  'BMW',
  'Tesla',
  'Volvo',
  'Kia',
  'Hyundai',
  'Nissan',
  'Subaru',
  'Volkswagen',
] as const;

const COMPETITOR_SUGGESTIONS: Record<string, string[]> = {
  Lexus: ['UX 300h', 'LBX', 'NX 200', 'NX 350h', 'ES 200', 'ES 300h', 'RX 350h'],
  Honda: ['HR-V', 'CR-V 1.5T', 'Civic e:HEV', 'Fit e:HEV'],
  Mazda: ['CX-30', 'CX-5', 'CX-60', 'Mazda3'],
  'Mercedes-Benz': ['GLA 180 / 200', 'GLB 200', 'GLC 200', 'C 200', 'E 200'],
  BMW: ['X1', 'X3', 'iX1', '320i', '2 Series Gran Coupe'],
  Tesla: ['Model Y', 'Model 3'],
  Volvo: ['XC40', 'XC60', 'EX30'],
  Kia: ['Sportage', 'Sorento', 'EV6', 'Carnival'],
  Hyundai: ['Tucson L', 'Custin', 'Santa Fe', 'IONIQ 5'],
  Nissan: ['Kicks e-POWER', 'X-Trail e-POWER', 'Sentra'],
  Subaru: ['Crosstrek', 'Forester'],
  Volkswagen: ['T-Roc', 'Tiguan', 'Golf'],
};

interface SlotConfig {
  mode: 'toyota' | 'crossbrand';
  brand: string;
  queryModel: string;
  externalSpec: CrossBrandSpecItem | null;
  loading: boolean;
  error: string | null;
  officialSiteUrl?: string;
  cached?: boolean;
}

interface CompareRow {
  key: string;
  label: string;
  getToyotaVal: (v: Vehicle, trimIdx: number) => string;
  getCrossBrandVal: (spec: CrossBrandSpecItem | null) => string;
}

export const CompareWorkbench: React.FC = () => {
  const { vehicles, consultantProfile, compareIds, setCompareSlot, openBookingWithPrefill } = useShowroom();
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [trimIndices, setTrimIndices] = useState<[number, number, number]>([0, 0, 0]);
  const [packageModelId, setPackageModelId] = useState<string>(vehicles[0]?.id || 'corolla-cross');
  const [sameModelQuickId, setSameModelQuickId] = useState<string>('corolla-cross');

  const [slots, setSlots] = useState<[SlotConfig, SlotConfig, SlotConfig]>([
    { mode: 'toyota', brand: 'Honda', queryModel: 'CR-V 1.5T', externalSpec: null, loading: false, error: null, cached: false },
    { mode: 'toyota', brand: 'Mazda', queryModel: 'CX-5', externalSpec: null, loading: false, error: null, cached: false },
    { mode: 'toyota', brand: 'Lexus', queryModel: 'NX 200', externalSpec: null, loading: false, error: null, cached: false },
  ]);

  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  const selectedVehicles = useMemo(() => {
    return [0, 1, 2].map((slotIdx) => {
      const id = compareIds[slotIdx] || vehicles[slotIdx]?.id || vehicles[0]?.id;
      return vehicles.find((v) => v.id === id) || vehicles[0];
    });
  }, [compareIds, vehicles]);

  const multiTrimVehicles = useMemo(() => vehicles.filter((v) => v.trims.length >= 2), [vehicles]);

  const applySameModelTrimComparison = (targetVehicleId: string) => {
    const v = vehicles.find((item) => item.id === targetVehicleId);
    if (!v) return;
    setSameModelQuickId(v.id);
    setCompareSlot(0, v.id);
    setCompareSlot(1, v.id);
    setCompareSlot(2, v.id);
    setTrimIndices([
      0,
      Math.min(1, Math.max(0, v.trims.length - 1)),
      Math.min(2, Math.max(0, v.trims.length - 1)),
    ]);
    setSlots((prev) =>
      prev.map((s) => ({ ...s, mode: 'toyota' as const })) as [SlotConfig, SlotConfig, SlotConfig]
    );
  };

  const updateSlot = (idx: number, patch: Partial<SlotConfig>) => {
    setSlots((prev) => {
      const next = [...prev] as [SlotConfig, SlotConfig, SlotConfig];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const fetchCrossBrandSpec = async (slotIdx: number) => {
    const target = slots[slotIdx];
    if (!target.brand.trim() || !target.queryModel.trim()) {
      updateSlot(slotIdx, { error: '請輸入欲搜尋的品牌與車型名稱' });
      return;
    }

    updateSlot(slotIdx, { loading: true, error: null, officialSiteUrl: undefined, cached: false });
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const resp = await fetch('/api/ai/vehicle-specs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          brand: target.brand,
          model: target.queryModel,
        }),
      });
      const data = (await resp.json()) as {
        spec?: CrossBrandSpecItem;
        error?: string;
        cached?: boolean;
        degraded?: boolean;
        officialSiteUrl?: string;
      };
      if (!resp.ok || !data.spec) {
        updateSlot(slotIdx, {
          loading: false,
          error:
            data.error ||
            (resp.status === 429
              ? '即時搜尋暫時無法使用（已達配額或頻率上限），不編造競品數據。'
              : '無法查證此車型規格，請稍後再試。'),
          officialSiteUrl: data.officialSiteUrl,
          cached: false,
        });
        return;
      }
      updateSlot(slotIdx, {
        externalSpec: data.spec,
        loading: false,
        error: null,
        officialSiteUrl: data.spec.officialSourceUrl || data.officialSiteUrl,
        cached: Boolean(data.cached),
      });
    } catch (err) {
      updateSlot(slotIdx, {
        loading: false,
        error: err instanceof Error ? err.message : '即時搜尋失敗，請稍後再試。',
      });
    }
  };

  const rows: CompareRow[] = [
    {
      key: 'brandTrim',
      label: '品牌與比較等級',
      getToyotaVal: (v, idx) => `TOYOTA ${v.name}｜${v.trims[idx]?.name || '標準等級'}`,
      getCrossBrandVal: (s) => (s ? `${s.brand} ${s.model}｜${s.trimName}` : '請點擊上方「查證」載入台灣官網規格'),
    },
    {
      key: 'modelYear',
      label: '年式 (Model Year)',
      getToyotaVal: (v) => v.modelYear || '待原廠確認',
      getCrossBrandVal: (s) => s?.modelYear || '待原廠確認',
    },
    {
      key: 'manufactureYear',
      label: '出廠年份（與年式分開標示）',
      getToyotaVal: (v) => v.manufactureYear || '待原廠確認',
      getCrossBrandVal: (s) => s?.manufactureYear || '待原廠確認',
    },
    {
      key: 'powertrain',
      label: '動力型式',
      getToyotaVal: (v, idx) => v.trims[idx]?.powertrain || v.powertrain || '待原廠確認',
      getCrossBrandVal: (s) => s?.powertrain || '待原廠確認',
    },
    {
      key: 'price',
      label: '台灣官方參考售價',
      getToyotaVal: (v, idx) => {
        const p = v.trims[idx]?.price || v.startingPrice;
        return p > 0 ? `NT$ ${p.toLocaleString('zh-TW')}` : '待原廠確認／請洽門市';
      },
      getCrossBrandVal: (s) => s?.priceLabel || '待原廠確認',
    },
    {
      key: 'dimensions',
      label: '車身尺碼（長×寬×高／軸距）',
      getToyotaVal: (v) => v.dimensions || '待原廠確認',
      getCrossBrandVal: (s) => s?.dimensions || '待原廠確認',
    },
    {
      key: 'engine',
      label: '引擎與動力架構',
      getToyotaVal: (v, idx) => v.trims[idx]?.engineSpec || '待原廠確認',
      getCrossBrandVal: (s) => s?.engineSpec || '待原廠確認',
    },
    {
      key: 'horsepower',
      label: '動力輸出',
      getToyotaVal: (v, idx) => v.trims[idx]?.horsepower || '待原廠確認',
      getCrossBrandVal: (s) => s?.horsepower || '待原廠確認',
    },
    {
      key: 'fuel',
      label: '油耗 / 能耗參考',
      getToyotaVal: (v, idx) => v.trims[idx]?.fuelEconomy || '待原廠確認',
      getCrossBrandVal: (s) => s?.fuelEconomy || '待原廠確認',
    },
    {
      key: 'safety',
      label: '主被動安全科技',
      getToyotaVal: (v, idx) => v.trims[idx]?.safetyFeatures || '待原廠確認',
      getCrossBrandVal: (s) => s?.safetyFeatures || '待原廠確認',
    },
    {
      key: 'warranty',
      label: '台灣原廠保固',
      getToyotaVal: (v) => v.warranty || '待原廠確認',
      getCrossBrandVal: (s) => s?.warranty || '待原廠確認',
    },
    {
      key: 'colors',
      label: '車色選擇',
      getToyotaVal: (v) => `${v.colors.length} 種（${v.colors.slice(0, 3).join('、')}${v.colors.length > 3 ? '…' : ''}）`,
      getCrossBrandVal: (s) => s?.colorsLabel || '待原廠確認',
    },
    {
      key: 'highlights',
      label: '等級亮點 / 定位',
      getToyotaVal: (v, idx) => v.trims[idx]?.highlights || v.subtitle,
      getCrossBrandVal: (s) => s?.highlights || '待原廠確認',
    },
    {
      key: 'sourceVerify',
      label: '資料來源與查核日期',
      getToyotaVal: (v) => `${v.officialSourceLabel}（查核日：${v.lastVerifiedAt}）`,
      getCrossBrandVal: (s) =>
        s
          ? `${s.brand} 台灣官網優先查證（查核日：${s.lastVerifiedAt || '今日'}）`
          : '待查證台灣官網',
    },
  ];

  const evaluatedRows = rows.map((row) => {
    const values = [0, 1, 2].map((idx) => {
      const slot = slots[idx];
      if (slot.mode === 'crossbrand') {
        return row.getCrossBrandVal(slot.externalSpec);
      }
      const v = selectedVehicles[idx];
      return v ? row.getToyotaVal(v, trimIndices[idx] || 0) : '-';
    });
    const allEqual = values.every((val) => val === values[0]);
    return { ...row, values, isDifferent: !allEqual };
  });

  const visibleRows = onlyDifferences ? evaluatedRows.filter((r) => r.isDifferent) : evaluatedRows;

  const packageVehicle = vehicles.find((v) => v.id === packageModelId) || vehicles[0];

  const slotSummaryNames = [0, 1, 2]
    .map((idx) => {
      const slot = slots[idx];
      if (slot.mode === 'crossbrand') {
        return `${slot.brand} ${slot.queryModel}`;
      }
      const v = selectedVehicles[idx];
      const trim = v?.trims[trimIndices[idx] || 0]?.name;
      return v ? `${v.name}${trim ? `(${trim})` : ''}` : '';
    })
    .filter(Boolean)
    .join(' vs ');

  const handleCompareQuote = () => {
    openBookingWithPrefill({
      vehicleName: slotSummaryNames,
      inquiryType: '精準報價詢價',
      notes: `我想比較這三款車型／等級：${slotSummaryNames}，請協助提供各等級現金／分期報價與建議。`,
    });
  };

  const lineCompareUrl = `https://line.me/R/msg/text/?${encodeURIComponent(
    `您好${consultantProfile.advisorName}顧問，我在網站上比較了這三款車型想進一步詢價：\n${slotSummaryNames}`
  )}`;

  return (
    <section id="compare" className="py-14 sm:py-20 border-t border-zinc-200 dark:border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
              02. 三車規格差異與跨品牌 / 同車系比較矩陣
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 text-balance">
              同車系等級對照或跨品牌三車比較，表格標示核心差異
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              可自由搭配 Toyota 同車系不同等級、不同車系，或任一欄位切換至「跨品牌即時查證」直接比對 Lexus、Honda、Mazda、Benz、BMW、Tesla 等真實官方規格。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setOnlyDifferences((prev) => !prev)}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                onlyDifferences
                  ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                  : 'bg-white dark:bg-[#141619] border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:border-zinc-400'
              }`}
            >
              {onlyDifferences ? <Eye className="w-4 h-4 shrink-0" /> : <EyeOff className="w-4 h-4 shrink-0" />}
              <span>{onlyDifferences ? '顯示全部規格' : '僅顯示差異項目'}</span>
            </button>
            <a
              href={lineCompareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#06C755] text-white text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>LINE 一鍵詢價</span>
            </a>
            <button
              type="button"
              onClick={handleCompareQuote}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <span>預約試乘與報價</span>
            </button>
          </div>
        </div>

        {/* Same-model multi-trim comparison preset bar */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
            <Layers className="w-4 h-4 text-[#EB0A1E] shrink-0" />
            <span className="font-semibold">快速比較「同車系不同等級」配備差異：</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="選擇要比較多等級的 Toyota 車款"
              value={sameModelQuickId}
              onChange={(e) => applySameModelTrimComparison(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-medium text-zinc-900 dark:text-zinc-100 max-w-full"
            >
              {multiTrimVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  TOYOTA {v.name} ({v.trims.length} 等級)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => applySameModelTrimComparison(sameModelQuickId)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#EB0A1E] text-white text-xs font-semibold hover:bg-[#c80819] whitespace-nowrap"
            >
              載入該車系三等級對照
            </button>
            <a
              href={phoneHref}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-mono-nums text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 hover:border-[#EB0A1E] whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 text-[#EB0A1E]" />
              <span>{consultantProfile.phone}</span>
            </a>
          </div>
        </div>

        {/* 3-Column Selector + Matrix */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
            <span>
              Toyota 全車系與同車系等級對照：100% 採用本地／Firestore 已驗證資料庫比對（<strong className="text-emerald-600 dark:text-emerald-400">0 Gemini API 消耗</strong>）。
            </span>
            <span>切換欄位至「跨品牌」並點擊「查證」時才呼叫即時搜尋，並自動快取 24 小時降低 API 成本。</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60">
                  <th className="w-40 p-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 align-bottom">
                    規格項目
                  </th>
                  {[0, 1, 2].map((slotIdx) => {
                    const slot = slots[slotIdx];
                    const current = selectedVehicles[slotIdx];
                    const trims = current?.trims || [];
                    const brandSuggestions = COMPETITOR_SUGGESTIONS[slot.brand] || [];
                    return (
                      <th key={slotIdx} className="p-4 align-top w-1/4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                              比較車款 0{slotIdx + 1}
                            </span>
                            <div className="inline-flex rounded-lg bg-zinc-200/70 dark:bg-zinc-800 p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => updateSlot(slotIdx, { mode: 'toyota' })}
                                className={`px-2 py-1 rounded-md font-medium transition-colors ${
                                  slot.mode === 'toyota'
                                    ? 'bg-white dark:bg-[#141619] text-zinc-900 dark:text-white shadow-sm'
                                    : 'text-zinc-500 dark:text-zinc-400'
                                }`}
                              >
                                Toyota
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSlot(slotIdx, { mode: 'crossbrand' })}
                                className={`px-2 py-1 rounded-md font-medium transition-colors ${
                                  slot.mode === 'crossbrand'
                                    ? 'bg-white dark:bg-[#141619] text-[#EB0A1E] shadow-sm'
                                    : 'text-zinc-500 dark:text-zinc-400'
                                }`}
                              >
                                跨品牌
                              </button>
                            </div>
                          </div>

                          {slot.mode === 'toyota' ? (
                            <>
                              <select
                                aria-label={`選擇第 ${slotIdx + 1} 款比較車型`}
                                value={current?.id || ''}
                                onChange={(e) => {
                                  setCompareSlot(slotIdx, e.target.value);
                                  setTrimIndices((prev) => {
                                    const next: [number, number, number] = [...prev];
                                    next[slotIdx] = 0;
                                    return next;
                                  });
                                }}
                                className="w-full min-w-0 min-h-[40px] px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0C0E] text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                              >
                                {vehicles.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.name}
                                  </option>
                                ))}
                              </select>
                              {trims.length > 0 && (
                                <select
                                  aria-label={`選擇第 ${slotIdx + 1} 款等級`}
                                  value={trimIndices[slotIdx] || 0}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setTrimIndices((prev) => {
                                      const next: [number, number, number] = [...prev];
                                      next[slotIdx] = val;
                                      return next;
                                    });
                                  }}
                                  className="w-full min-w-0 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-300"
                                >
                                  {trims.map((t, tIdx) => (
                                    <option key={`${t.name}-${tIdx}`} value={tIdx}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {current?.officialSourceUrl && (
                                <a
                                  href={current.officialSourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[10px] font-normal text-zinc-500 hover:text-[#EB0A1E] underline truncate max-w-full"
                                >
                                  <Globe className="w-3 h-3 shrink-0" />
                                  <span>toyota.com.tw 原廠網頁</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                </a>
                              )}
                            </>
                          ) : (
                            <div className="space-y-2">
                              <select
                                aria-label={`選擇第 ${slotIdx + 1} 款競品品牌`}
                                value={slot.brand}
                                onChange={(e) => {
                                  const nextBrand = e.target.value;
                                  const firstModel = COMPETITOR_SUGGESTIONS[nextBrand]?.[0] || '';
                                  updateSlot(slotIdx, {
                                    brand: nextBrand,
                                    queryModel: firstModel || slot.queryModel,
                                  });
                                }}
                                className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0C0E] text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                              >
                                {COMPETITOR_BRANDS.map((b) => (
                                  <option key={b} value={b}>
                                    {b}（台灣官網優先）
                                  </option>
                                ))}
                              </select>
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  list={`crossbrand-models-${slotIdx}`}
                                  value={slot.queryModel}
                                  onChange={(e) => updateSlot(slotIdx, { queryModel: e.target.value })}
                                  placeholder="輸入台灣販售車型"
                                  className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0C0E] text-xs font-normal text-zinc-900 dark:text-zinc-100"
                                />
                                <datalist id={`crossbrand-models-${slotIdx}`}>
                                  {brandSuggestions.map((ex) => (
                                    <option key={ex} value={ex} />
                                  ))}
                                </datalist>
                                <button
                                  type="button"
                                  disabled={slot.loading}
                                  onClick={() => fetchCrossBrandSpec(slotIdx)}
                                  className="min-h-[36px] px-2.5 rounded-lg bg-[#EB0A1E] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 hover:bg-[#c80819] disabled:opacity-50"
                                >
                                  {slot.loading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Search className="w-3.5 h-3.5" />
                                  )}
                                  <span>查證</span>
                                </button>
                              </div>
                              {slot.error && (
                                <div className="space-y-1">
                                  <p className="text-[11px] font-normal text-[#EB0A1E] leading-snug">
                                    {slot.error}（嚴禁編造競品數據）
                                  </p>
                                  {slot.officialSiteUrl && (
                                    <a
                                      href={slot.officialSiteUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:text-[#EB0A1E] underline"
                                    >
                                      <Globe className="w-3 h-3 shrink-0" />
                                      <span>直接前往 {slot.brand} 台灣官網查閱</span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </a>
                                  )}
                                </div>
                              )}
                              {slot.externalSpec && (
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                                  {slot.cached && (
                                    <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                      快取（0 AI 消耗）
                                    </span>
                                  )}
                                  {slot.externalSpec.officialSourceUrl && (
                                    <a
                                      href={slot.externalSpec.officialSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#EB0A1E] underline truncate max-w-full"
                                    >
                                      <Globe className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{slot.externalSpec.brand} 台灣官方連結</span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </a>
                                  )}
                                  {slot.externalSpec.sources.slice(0, 2).map((src) => (
                                    <a
                                      key={src.url}
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] font-normal text-zinc-500 hover:text-[#EB0A1E] underline truncate max-w-full"
                                    >
                                      <span className="truncate">{src.title}</span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {visibleRows.map((row) => (
                  <tr
                    key={row.key}
                    className={
                      row.isDifferent ? 'bg-[#EB0A1E]/[0.03] dark:bg-[#EB0A1E]/[0.06]' : ''
                    }
                  >
                    <td className="p-4 text-xs font-medium text-zinc-600 dark:text-zinc-400 align-top">
                      <div className="flex items-center gap-2">
                        <span>{row.label}</span>
                        {row.isDifferent && (
                          <span className="text-[11px] font-semibold text-[#EB0A1E]">差異</span>
                        )}
                      </div>
                    </td>
                    {row.values.map((val, idx) => (
                      <td
                        key={`${row.key}-${idx}`}
                        className={`p-4 text-xs sm:text-sm align-top tabular-nums ${
                          row.isDifferent
                            ? 'font-medium text-zinc-900 dark:text-zinc-100'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Standard vs Deluxe vs Multimedia Package Comparison */}
        {packageVehicle && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                  原車標配 vs 精裝版 vs 影音精裝版 實務對照
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  切換下方車款，檢視三種購車配置組合差異與透明報價原則
                </p>
              </div>
              <select
                aria-label="選擇查看精裝版本比較的車款"
                value={packageVehicle.id}
                onChange={(e) => setPackageModelId(e.target.value)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] text-sm font-medium text-zinc-900 dark:text-zinc-100 max-w-full"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    TOYOTA {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {(
                [
                  {
                    key: 'standard',
                    label: '方案 A｜原車標配',
                    accent: false,
                    data: packageVehicle.packages.standard,
                  },
                  {
                    key: 'deluxe',
                    label: '方案 B｜精裝版',
                    accent: false,
                    data: packageVehicle.packages.deluxe,
                  },
                  {
                    key: 'multimedia',
                    label: '方案 C｜影音精裝版',
                    accent: true,
                    data: packageVehicle.packages.multimedia,
                  },
                ] as const
              ).map((tier) => (
                <div
                  key={tier.key}
                  className={`rounded-2xl p-6 border flex flex-col justify-between gap-6 ${
                    tier.accent
                      ? 'border-[#EB0A1E]/50 bg-white dark:bg-[#141619]'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-[#EB0A1E]">{tier.label}</span>
                      <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                        {tier.data.title}
                      </h4>
                      <p className="text-xs font-mono-nums text-zinc-500 dark:text-zinc-400">
                        {tier.data.priceDelta > 0
                          ? `參考升級價差 +NT$ ${tier.data.priceDelta.toLocaleString('zh-TW')}`
                          : tier.key === 'standard'
                            ? '依原車建議售價'
                            : '依車型專案報價（可於後台編輯）'}
                      </p>
                    </div>
                    <ul className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                      {tier.data.items.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300"
                        >
                          <Check className="w-4 h-4 text-[#EB0A1E] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openBookingWithPrefill({
                        vehicleName: packageVehicle.name,
                        trimName: tier.label,
                        inquiryType: '精準報價詢價',
                        notes: `我想詢問 ${packageVehicle.name} 搭配「${tier.label}」的詳細配件清單與實際報價。`,
                      })
                    }
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      tier.accent
                        ? 'bg-[#EB0A1E] text-white hover:bg-[#c80819]'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    索取此版本明細報價
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
