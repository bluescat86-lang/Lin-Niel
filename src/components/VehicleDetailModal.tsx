import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  GitCompare,
  Calculator,
  MessageCircle,
  Phone,
  ShieldCheck,
  X,
  Car,
} from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import { ANGLE_META, VehicleImageGuard } from './VehicleImageGuard';
import type { ImageAngle } from '../types';

const COLOR_HEX_MAP: Record<string, string> = {
  雪貂白: '#F4F4F0',
  鉑鑽白: '#F8F8F6',
  貴族白: '#F3F2EE',
  極光銀: '#C8CDD3',
  星鑽銀: '#B8BEC6',
  星河銀: '#AEB5BE',
  雲河灰: '#6A6E75',
  藍曜灰: '#4B5563',
  檀木黑: '#16181D',
  靜謐黑: '#111317',
  曜石黑: '#0D0E12',
  炫魅紅: '#B80D1F',
  熾焰紅: '#EB0A1E',
  曜石藍: '#1E3A5F',
  湛藍: '#2563EB',
  尊爵銅: '#8B5E3C',
  芥末黃: '#D4A72C',
  雙色塗裝: 'linear-gradient(135deg, #16181D 50%, #D4CFC7 50%)',
};

export const VehicleDetailModal: React.FC = () => {
  const {
    vehicles,
    consultantProfile,
    activeVehicleModalId,
    setActiveVehicleModalId,
    compareIds,
    toggleCompareId,
    setFinancePresetPrice,
    openBookingWithPrefill,
  } = useShowroom();

  const vehicle = vehicles.find((v) => v.id === activeVehicleModalId) || null;
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);
  const [selectedTrimIdx, setSelectedTrimIdx] = useState(0);
  const [selectedAngle, setSelectedAngle] = useState<ImageAngle>('front');
  const [activePackageTab, setActivePackageTab] = useState<'standard' | 'deluxe' | 'multimedia'>('standard');

  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  useEffect(() => {
    setSelectedColorIdx(0);
    setSelectedTrimIdx(0);
    setSelectedAngle('front');
    setActivePackageTab('standard');
  }, [activeVehicleModalId]);

  if (!vehicle) return null;

  const trims = vehicle.trims.length > 0 ? vehicle.trims : [];
  const activeTrim = trims[selectedTrimIdx] || trims[0];
  const selectedColor = vehicle.colors[selectedColorIdx] || '依原廠公告色系';
  const displayPrice = activeTrim && activeTrim.price > 0 ? activeTrim.price : vehicle.startingPrice;
  const isInCompare = compareIds.includes(vehicle.id);
  const pkg = vehicle.packages[activePackageTab];

  // Resolve angle asset: prefer trim-specific verified asset (e.g. GR SPORT / ADVENTURE / Hybrid), else vehicle angle
  const trimAngleAsset = activeTrim?.angleImages?.find((a) => a.angle === selectedAngle && a.verified && a.url);
  const baseAngleAsset = vehicle.angleImages.find((a) => a.angle === selectedAngle);
  const activeAngleAsset = trimAngleAsset || baseAngleAsset;
  const activeAngleMeta = ANGLE_META.find((m) => m.angle === selectedAngle) || ANGLE_META[0];

  const handleGoFinance = () => {
    if (displayPrice > 0) {
      setFinancePresetPrice(displayPrice);
    }
    setActiveVehicleModalId(null);
    const el = document.getElementById('calculators');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleBookLine = () => {
    const trimLabel = activeTrim?.name || '';
    const pkgLabel =
      activePackageTab === 'standard'
        ? '原車標配'
        : activePackageTab === 'deluxe'
          ? '精裝版'
          : '影音精裝版';
    setActiveVehicleModalId(null);
    openBookingWithPrefill({
      vehicleName: vehicle.name,
      trimName: `${trimLabel} (${selectedColor} / ${pkgLabel})`,
      inquiryType: '精準報價詢價',
      notes: `我想詢問 ${vehicle.name}（${trimLabel}｜車色：${selectedColor}｜版本：${pkgLabel}）的最新售價、優惠方案與交期。`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${vehicle.name} 詳細規格`}
    >
      <div className="w-full max-w-4xl max-h-[94dvh] sm:max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        {/* Sticky modal header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-5 sm:px-6 py-4 bg-white/95 dark:bg-[#141619]/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{vehicle.category}</span>
              <span aria-hidden="true">·</span>
              <span>{vehicle.powertrain}</span>
              <span aria-hidden="true">·</span>
              <span>{vehicle.inventoryStatus}</span>
            </div>
            <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
              TOYOTA {vehicle.name}
            </h3>
          </div>
          <button
            onClick={() => setActiveVehicleModalId(null)}
            aria-label="關閉視窗"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8">
          {/* Top split: 5-Angle Vehicle Gallery + Color & Price */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 flex flex-col gap-3">
              <div className="relative rounded-2xl overflow-hidden bg-zinc-950 aspect-video min-h-[220px]">
                <VehicleImageGuard
                  asset={activeAngleAsset}
                  fallbackUrl={selectedAngle === 'front' ? vehicle.imageUrl : ''}
                  fallbackVerified={selectedAngle === 'front' && vehicle.hasCustomPhoto}
                  vehicleName={vehicle.name}
                  modelYear={vehicle.modelYear}
                  generation={vehicle.generation}
                  trimName={activeTrim?.name || '台灣原廠標準外觀'}
                  angleLabel={activeAngleMeta.label}
                  officialSourceUrl={vehicle.officialSourceUrl}
                />
              </div>

              {/* 5-Angle Selector Tabs */}
              <div className="grid grid-cols-5 gap-1.5">
                {ANGLE_META.map((meta) => {
                  const trimHas = Boolean(activeTrim?.angleImages?.find((a) => a.angle === meta.angle && a.verified && a.url));
                  const baseHas = Boolean(vehicle.angleImages.find((a) => a.angle === meta.angle && a.verified && a.url));
                  const isVerifiedAngle = trimHas || baseHas;
                  const active = selectedAngle === meta.angle;
                  return (
                    <button
                      key={meta.angle}
                      type="button"
                      onClick={() => setSelectedAngle(meta.angle)}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-medium flex flex-col items-center justify-center transition-colors ${
                        active
                          ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                      }`}
                    >
                      <span>{meta.shortLabel}</span>
                      <span className={`text-[10px] ${active ? 'text-white/85' : isVerifiedAngle ? 'text-emerald-500' : 'text-zinc-400'}`}>
                        {isVerifiedAngle ? '已核對' : '待更新'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    建議售價參考
                  </p>
                  <p className="text-2xl font-bold font-mono-nums text-zinc-900 dark:text-zinc-100 mt-1">
                    {displayPrice > 0
                      ? `NT$ ${displayPrice.toLocaleString('zh-TW')} 起`
                      : '待顧問更新／請洽北都敦化'}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                    {vehicle.priceNote}
                  </p>
                </div>

                {/* Color Selector */}
                <div>
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                    車色選擇：<span className="font-semibold text-zinc-900 dark:text-white">{selectedColor}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {vehicle.colors.map((colorName, idx) => {
                      const swatch = COLOR_HEX_MAP[colorName] || '#71717A';
                      const active = idx === selectedColorIdx;
                      return (
                        <button
                          key={colorName}
                          type="button"
                          onClick={() => setSelectedColorIdx(idx)}
                          className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors ${
                            active
                              ? 'border-[#EB0A1E] bg-[#EB0A1E]/10 text-zinc-900 dark:text-white'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-zinc-400/50 shrink-0"
                            style={{ background: swatch }}
                          />
                          <span>{colorName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Promo & Stock info */}
                <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    交期與專案說明｜{vehicle.inventoryStatus}
                  </p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {vehicle.promoNote}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleCompareId(vehicle.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    isInCompare
                      ? 'border-[#EB0A1E] bg-[#EB0A1E]/10 text-[#EB0A1E]'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <GitCompare className="w-4 h-4 shrink-0" />
                  <span>{isInCompare ? '已在三車比較' : '加入三車比較'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoFinance}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Calculator className="w-4 h-4 shrink-0" />
                  <span>帶入貸款試算</span>
                </button>
              </div>
            </div>
          </div>

          {/* Official Year / Generation / Dimensions / Warranty / Source Verification Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-4">
            <div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">年式 (Model Year)</p>
              <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {vehicle.modelYear || '待原廠確認'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">出廠年份（與年式分開標示）</p>
              <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {vehicle.manufactureYear || '待原廠確認'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">車型世代</p>
              <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {vehicle.generation || '待原廠確認'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">車身尺碼（長×寬×高／軸距）</p>
              <p className="text-xs sm:text-sm font-mono-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                {vehicle.dimensions || '待原廠確認'}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">台灣原廠新車與電池保固</p>
              <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 mt-0.5">
                {vehicle.warranty || '待原廠確認'}
              </p>
            </div>
            <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                資料來源：{vehicle.officialSourceLabel} · 最後更新：{vehicle.lastUpdatedAt} · 最後查核：{vehicle.lastVerifiedAt}
              </span>
              {vehicle.officialSourceUrl && (
                <a
                  href={vehicle.officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#EB0A1E] font-medium hover:underline"
                >
                  <span>開啟台灣 Toyota 原廠頁面</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Trims & Official Specs */}
          <div className="space-y-4">
            <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              車型等級與規格配備（依台灣原廠資料為基準）
            </h4>
            <div className="flex flex-wrap gap-2">
              {trims.map((trim, idx) => (
                <button
                  key={trim.name}
                  type="button"
                  onClick={() => setSelectedTrimIdx(idx)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors ${
                    idx === selectedTrimIdx
                      ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                      : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                  }`}
                >
                  {trim.name}
                </button>
              ))}
            </div>

            {activeTrim && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-5">
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">動力編成</p>
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {activeTrim.powertrain}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">等級建議售價</p>
                  <p className="text-sm font-semibold font-mono-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {activeTrim.price > 0
                      ? `NT$ ${activeTrim.price.toLocaleString('zh-TW')}`
                      : '待顧問更新／請洽現場或 LINE'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">引擎與排氣量架構</p>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-0.5">
                    {activeTrim.engineSpec}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">動力輸出</p>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-0.5">
                    {activeTrim.horsepower}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">油耗 / 能耗表現</p>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-0.5">
                    {activeTrim.fuelEconomy}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">主動安全科技</p>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-0.5">
                    {activeTrim.safetyFeatures}
                  </p>
                </div>
                <div className="md:col-span-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">核心優勢解析</p>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-1 leading-relaxed">
                    {activeTrim.highlights}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Standard vs Deluxe vs Multimedia Comparison */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                原車標配 / 精裝版 / 影音精裝版 差異比較
              </h4>
              <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                {(
                  [
                    { key: 'standard', label: '原車標配' },
                    { key: 'deluxe', label: '精裝版' },
                    { key: 'multimedia', label: '影音精裝版' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActivePackageTab(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      activePackageTab === tab.key
                        ? 'bg-white dark:bg-[#1E2025] text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 bg-white dark:bg-zinc-900/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {pkg.title}
                </p>
                <span className="text-xs font-mono-nums font-medium text-zinc-600 dark:text-zinc-300">
                  {pkg.priceDelta > 0
                    ? `參考加價：+ NT$ ${pkg.priceDelta.toLocaleString('zh-TW')}`
                    : activePackageTab === 'standard'
                      ? '依原廠空車建議售價計算'
                      : '實際套件明細與加購價依北都專案報價'}
                </span>
              </div>
              <ul className="space-y-2">
                {pkg.items.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300">
                    <Check className="w-4 h-4 text-[#EB0A1E] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Owner Real-world Feedback (Separated from official specs) */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 bg-zinc-50 dark:bg-zinc-900/50 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <ShieldCheck className="w-4 h-4 text-[#EB0A1E]" />
              <span>車主實際油耗、使用心得與市場評價（與官方數據區分呈現）</span>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {vehicle.ownerFeedbackSummary}
            </p>
          </div>

          {/* Bottom Action CTA */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <button
              type="button"
              onClick={handleBookLine}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Car className="w-4 h-4 shrink-0" />
              <span>預約賞車／取得報價</span>
            </button>
            <a
              href={`https://line.me/R/msg/text/?${encodeURIComponent(`您好${consultantProfile.advisorName}顧問，我想詢價 TOYOTA ${vehicle.name}（${activeTrim?.name || ''}／車色：${selectedColor}）。`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 py-3 rounded-xl bg-[#06C755] hover:opacity-90 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>LINE 一鍵詢價</span>
            </a>
            <a
              href={phoneHref}
              className="min-h-[48px] px-4 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Phone className="w-4 h-4 text-[#EB0A1E] shrink-0" />
              <span className="font-mono-nums">{consultantProfile.phone}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
