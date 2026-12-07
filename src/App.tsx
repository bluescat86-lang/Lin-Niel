import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  Calculator,
  Car,
  ChevronRight,
  GitCompare,
  Lock,
  MessageCircle,
  Moon,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  ExternalLink,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShowroomProvider, useShowroom } from './context/ShowroomContext';
import { VehicleImageGuard } from './components/VehicleImageGuard';
import { VehicleDetailModal } from './components/VehicleDetailModal';
import { CompareWorkbench } from './components/CompareWorkbench';
import { AccessoryBuilder } from './components/AccessoryBuilder';
import { AIConsultantPanel } from './components/AIConsultantPanel';
import { CalculatorsPanel } from './components/CalculatorsPanel';
import { CatalogAndKnowledgeSection } from './components/CatalogAndKnowledgeSection';
import { ConsultantAndBookingSection } from './components/ConsultantAndBookingSection';
import { AdminDashboard } from './components/AdminDashboard';
import { OfflineBanner, PWAInstallButton } from './components/PWABanner';

const CATEGORY_TABS = [
  { key: 'ALL', label: '全車系' },
  { key: 'SUV', label: 'SUV 休旅' },
  { key: 'Sedan', label: 'Sedan 房車' },
  { key: 'MPV', label: 'MPV 商旅' },
  { key: 'EV', label: '純電 / PHEV' },
  { key: 'GR', label: 'GR 性能' },
  { key: 'Commercial', label: '商用車' },
] as const;

const ShowroomApp: React.FC = () => {
  const {
    theme,
    toggleTheme,
    isAdmin,
    vehicles,
    consultantProfile,
    compareIds,
    toggleCompareId,
    setActiveVehicleModalId,
    openBookingWithPrefill,
  } = useShowroom();

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const [featuredIdx, setFeaturedIdx] = useState(0);
  const [portraitFailed, setPortraitFailed] = useState(false);

  const featuredCandidates = useMemo(() => {
    const preferredIds = ['rav4', 'corolla-cross', 'crown-crossover', 'bz4x', 'alphard'];
    const found = preferredIds
      .map((id) => vehicles.find((v) => v.id === id))
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    return found.length > 0 ? found : vehicles.slice(0, 4);
  }, [vehicles]);

  const featuredVehicle = featuredCandidates[featuredIdx % Math.max(1, featuredCandidates.length)] || vehicles[0];
  const featuredFrontAsset = featuredVehicle?.angleImages.find((a) => a.angle === 'front');

  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  const filteredVehicles = useMemo(() => {
    return vehicles.filter((v) => {
      const catMatch = categoryFilter === 'ALL' || v.category === categoryFilter;
      const q = searchQuery.trim().toLowerCase();
      const textMatch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.subtitle.toLowerCase().includes(q) ||
        v.powertrain.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [vehicles, categoryFilter, searchQuery]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#0B0C0E] text-zinc-900 dark:text-zinc-100 pb-24 md:pb-0 transition-colors duration-200 overflow-x-clip">
      {/* Top Bar Contract: 3 zones, 1-line brand wordmark, 5 concise links, 1 primary CTA */}
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-white/90 dark:bg-[#0B0C0E]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/80">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            className="text-sm sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0"
          >
            TOYOTA NIEL AI
          </a>

          <nav
            aria-label="主導覽列"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-300"
          >
            <a href="#lineup" className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              車系展示
            </a>
            <a href="#compare" className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              配備比較
            </a>
            <a href="#ai-consultant" className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI 顧問
            </a>
            <a href="#calculators" className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              試算工具
            </a>
            <a href="#consultant-booking" className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              顧問預約
            </a>
          </nav>

          <button
            type="button"
            onClick={() => openBookingWithPrefill({ inquiryType: '預約賞車試乘' })}
            className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            預約賞車
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Section with Consultant Portrait, Career Credentials & Direct Contact */}
        <section className="relative overflow-hidden border-b border-zinc-200 dark:border-zinc-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              {/* Left Copy + Consultant Credentials Card */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6 flex flex-col justify-between gap-6 min-w-0"
              >
                <div className="space-y-4">
                  <p className="text-xs font-semibold tracking-wider text-[#EB0A1E]">
                    {consultantProfile.branch}｜{consultantProfile.advisorName} 專屬智慧購車中心
                  </p>
                  <h1 className="text-2xl sm:text-4xl lg:text-[40px] font-bold tracking-tight leading-[1.2] text-zinc-900 dark:text-white text-balance">
                    以原廠技師視角與即時 AI 查證，買對您的下一台 Toyota
                  </h1>
                  <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-xl">
                    集結台灣 Toyota 全車系規格、同車系／跨品牌三車對照、原車／精裝／影音精裝比較、Gemini 即時搜尋與貸款試算，打造零話術的數位展間。
                  </p>

                  {/* Consultant Identity & Career Experience Card on Homepage */}
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shrink-0">
                      {!portraitFailed && consultantProfile.portraitUrl ? (
                        <img
                          src={consultantProfile.portraitUrl}
                          alt={`${consultantProfile.advisorName} 銷售顧問形象照`}
                          referrerPolicy="no-referrer"
                          onError={() => setPortraitFailed(true)}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-sm font-bold text-white bg-zinc-900">
                          林湧勝
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-base font-bold text-zinc-900 dark:text-white">
                          {consultantProfile.advisorName} {consultantProfile.advisorEnglish}
                        </span>
                        <span className="text-xs font-medium text-[#EB0A1E]">
                          {consultantProfile.branch}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed flex items-start gap-1.5">
                        <Award className="w-3.5 h-3.5 text-[#EB0A1E] shrink-0 mt-0.5" />
                        <span>
                          {consultantProfile.careerHistory.map((c) => c.role).join(' · ')}
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <a
                          href={consultantProfile.lineUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#06C755] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>LINE 一鍵詢價 ({consultantProfile.lineId})</span>
                        </a>
                        <a
                          href={phoneHref}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium font-mono-nums text-zinc-800 dark:text-zinc-200 hover:border-[#EB0A1E] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#EB0A1E]" />
                          <span>{consultantProfile.phone}</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => scrollTo('ai-consultant')}
                      className="min-h-[46px] px-5 py-3 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>立即諮詢 AI 購車顧問</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openBookingWithPrefill({ inquiryType: '預約賞車試乘' })}
                      className="min-h-[46px] px-5 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <span>預約北都敦化賞車試乘</span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>

                  {/* Utility toolbar: Dark/Light, PWA Install, Admin Console */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                      <span>{theme === 'dark' ? '淺色質感模式' : '曜石深色模式'}</span>
                    </button>

                    <PWAInstallButton />

                    <button
                      type="button"
                      onClick={() => setAdminOpen(true)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5 text-[#EB0A1E]" />
                      <span>{isAdmin ? '管理員後台 (已登入)' : '管理員登入'}</span>
                    </button>
                  </div>
                </div>
              </motion.div>

              {/* Right Official Lineup & Verification Showcase (Zero AI Car Images) */}
              <motion.div
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6 rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-[#0D0E11] text-white flex flex-col justify-between min-w-0"
              >
                <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-100">
                    <ShieldCheck className="w-4 h-4 text-[#EB0A1E] shrink-0" />
                    <span>台灣官網同步核對全車系 ({vehicles.length} 款)</span>
                  </span>
                  <a
                    href="https://www.toyota.com.tw/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white underline"
                  >
                    <span>toyota.com.tw 官方基準</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {featuredVehicle && (
                  <div className="flex-1 flex flex-col justify-between">
                    <button
                      type="button"
                      onClick={() => setActiveVehicleModalId(featuredVehicle.id)}
                      className="w-full aspect-video relative text-left block focus:outline-none"
                    >
                      <VehicleImageGuard
                        asset={featuredFrontAsset}
                        fallbackUrl={featuredVehicle.imageUrl}
                        fallbackVerified={featuredVehicle.hasCustomPhoto}
                        vehicleName={featuredVehicle.name}
                        modelYear={featuredVehicle.modelYear}
                        generation={featuredVehicle.generation}
                        angleLabel="車頭外觀"
                        officialSourceUrl={featuredVehicle.officialSourceUrl}
                        isAdmin={isAdmin}
                        onAdminAction={() => setAdminOpen(true)}
                      />
                    </button>

                    <div className="p-5 space-y-4 bg-[#101216] border-t border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] text-zinc-400 truncate">
                            年式：{featuredVehicle.modelYear} · 出廠：{featuredVehicle.manufactureYear}
                          </p>
                          <h2 className="text-base sm:text-lg font-bold text-white mt-0.5 truncate">
                            TOYOTA {featuredVehicle.name}
                          </h2>
                        </div>
                        <span className="text-sm font-bold font-mono-nums text-white shrink-0">
                          {featuredVehicle.startingPrice > 0
                            ? `NT$ ${featuredVehicle.startingPrice.toLocaleString('zh-TW')} 起`
                            : '待原廠確認'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        {featuredCandidates.map((cand, idx) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => setFeaturedIdx(idx)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                              cand.id === featuredVehicle.id
                                ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                                : 'bg-white/5 border-white/10 text-zinc-300 hover:border-white/30'
                            }`}
                          >
                            {cand.name}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <p className="text-[11px] text-zinc-400">
                          5 視角防錯圖資（車頭／車尾／側面／內裝／座艙）· 查核日 {featuredVehicle.lastVerifiedAt}
                        </p>
                        <button
                          type="button"
                          onClick={() => scrollTo('lineup')}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>瀏覽 {vehicles.length} 款全車系</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            </div>
          </div>
        </section>

        {/* Section 1: Toyota Taiwan Full Lineup Showroom */}
        <section id="lineup" className="py-14 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
                  01. Toyota 台灣全車系展示
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 text-balance">
                  完整車系陣容、等級車色與即時更新價格
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  點選任一車款即可查看官方車色、各等級規配、原車／精裝／影音精裝比較與車主口碑；未公告價位或庫存誠實標示為待顧問更新。
                </p>
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋車型或動力（例如 Hybrid）..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#EB0A1E]"
                />
              </div>
            </div>

            {/* Category filter tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setCategoryFilter(tab.key)}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === tab.key
                      ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                      : 'bg-white dark:bg-[#141619] border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 3-Column Vehicle Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredVehicles.map((vehicle) => {
                const inCompare = compareIds.includes(vehicle.id);
                const frontAsset = vehicle.angleImages.find((a) => a.angle === 'front');
                const verifiedAnglesCount = vehicle.angleImages.filter((a) => a.verified && a.url).length;
                return (
                  <article
                    key={vehicle.id}
                    className="group rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] overflow-hidden flex flex-col justify-between hover:-translate-y-0.5 transition-transform duration-200 min-w-0"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => setActiveVehicleModalId(vehicle.id)}
                        className="w-full aspect-video bg-zinc-900 overflow-hidden relative block text-left"
                      >
                        <VehicleImageGuard
                          asset={frontAsset}
                          fallbackUrl={vehicle.imageUrl}
                          fallbackVerified={vehicle.hasCustomPhoto}
                          vehicleName={vehicle.name}
                          modelYear={vehicle.modelYear}
                          generation={vehicle.generation}
                          angleLabel="車頭外觀"
                          officialSourceUrl={vehicle.officialSourceUrl}
                          isAdmin={isAdmin}
                          onAdminAction={() => setAdminOpen(true)}
                          compact={true}
                        />
                        {verifiedAnglesCount > 0 && (
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-4 py-2.5 flex items-center justify-between text-[11px] text-zinc-200">
                            <span>已核對原廠圖資 {verifiedAnglesCount}/5 視角</span>
                            <span>{vehicle.colors.length} 車色 · {vehicle.trims.length} 等級</span>
                          </div>
                        )}
                      </button>

                      <div className="p-5 space-y-2.5">
                        {/* Clean Zero-Pill Metadata */}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <span>{vehicle.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{vehicle.powertrain}</span>
                          <span aria-hidden="true">·</span>
                          <span>{vehicle.inventoryStatus}</span>
                        </div>

                        <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                          TOYOTA {vehicle.name}
                        </h3>

                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 space-y-0.5">
                          <p>
                            年式：<span className="font-medium text-zinc-900 dark:text-zinc-200">{vehicle.modelYear}</span>
                            {' · '}
                            出廠：<span className="font-medium text-zinc-900 dark:text-zinc-200">{vehicle.manufactureYear}</span>
                          </p>
                          <p className="truncate">
                            更新：{vehicle.lastUpdatedAt} · {vehicle.colors.length} 車色 · {vehicle.trims.length} 等級
                          </p>
                        </div>

                        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                          {vehicle.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">參考售價</span>
                        <span className="text-base font-bold font-mono-nums text-zinc-900 dark:text-zinc-100">
                          {vehicle.startingPrice > 0
                            ? `NT$ ${vehicle.startingPrice.toLocaleString('zh-TW')} 起`
                            : '待顧問更新 / 請洽詢'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveVehicleModalId(vehicle.id)}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                        >
                          規配與精裝比較
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            toggleCompareId(vehicle.id);
                            if (!inCompare) scrollTo('compare');
                          }}
                          className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                            inCompare
                              ? 'border-[#EB0A1E] bg-[#EB0A1E]/10 text-[#EB0A1E]'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <GitCompare className="w-3.5 h-3.5 shrink-0" />
                          <span>{inCompare ? '比較中' : '加入三車比較'}</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                        <a
                          href={`https://line.me/R/msg/text/?${encodeURIComponent(`您好${consultantProfile.advisorName}顧問，我想詢問 TOYOTA ${vehicle.name} 的最新報價與車源交期。`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#06C755] font-semibold inline-flex items-center gap-1 hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>LINE 一鍵詢價</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            openBookingWithPrefill({
                              vehicleName: vehicle.name,
                              inquiryType: '預約賞車試乘',
                            })
                          }
                          className="text-zinc-600 dark:text-zinc-300 hover:text-[#EB0A1E] font-medium"
                        >
                          預約試乘 →
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {filteredVehicles.length === 0 && (
              <div className="text-center py-12 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500">
                找不到符合條件的車款，請調整搜尋關鍵字或切換車身分類。
              </div>
            )}
          </div>
        </section>

        {/* Section 2: 3-Car Comparison (Same-Model Trims + Cross-Brand) & Package Comparison */}
        <CompareWorkbench />

        {/* Section 3: Visual Accessory Configurator */}
        <AccessoryBuilder />

        {/* Section 4: Gemini AI Consultant + Google Search Grounding + Cross-Brand */}
        <AIConsultantPanel />

        {/* Section 5: Loan & 4-Powertrain 5-Year TCO Calculators */}
        <CalculatorsPanel />

        {/* Section 6 & 7: PDF Electronic Catalogs & Searchable Knowledge Base */}
        <CatalogAndKnowledgeSection />

        {/* Section 8: Consultant Bio, Career, LINE Booking & iPhone Deployment Guide */}
        <ConsultantAndBookingSection />
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B0C0E] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              TOYOTA NIEL AI 智慧購車中心
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {consultantProfile.advisorName}｜{consultantProfile.branch}｜電話：{consultantProfile.phone}｜LINE ID：{consultantProfile.lineId}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-500">
              官方網站參考資料來源：台灣 Toyota 官網 (toyota.com.tw) · 所有售價、促銷與交期依實際合約及原廠公告為準
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-600 dark:text-zinc-400">
            <a href={phoneHref} className="hover:text-[#EB0A1E] font-mono-nums">
              電話：{consultantProfile.phone}
            </a>
            <a href={consultantProfile.lineUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[#EB0A1E]">
              LINE 線上諮詢
            </a>
            <a href={consultantProfile.messengerUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[#EB0A1E]">
              Facebook Messenger
            </a>
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="hover:text-[#EB0A1E] font-medium"
            >
              管理員登入後台
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Thumb Navigation Bar: pb-safe on outer container, fixed height h-14 on inner grid */}
      <nav
        aria-label="手機版快速導覽"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 pb-safe bg-white/95 dark:bg-[#0B0C0E]/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800"
      >
        <div className="h-14 grid grid-cols-5 items-center">
          {[
            { id: 'lineup', label: '車系', icon: Car },
            { id: 'compare', label: '比較', icon: GitCompare },
            { id: 'ai-consultant', label: 'AI 顧問', icon: Sparkles },
            { id: 'calculators', label: '試算', icon: Calculator },
            { id: 'consultant-booking', label: '預約', icon: UserCheck },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className="h-full flex flex-col items-center justify-center gap-0.5 text-zinc-600 dark:text-zinc-300 active:text-[#EB0A1E] min-w-0"
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-medium tracking-tight truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Offline Banner */}
      <VehicleDetailModal />
      <AdminDashboard isOpen={adminOpen} onClose={() => setAdminOpen(false)} />
      <OfflineBanner />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ShowroomProvider>
        <ShowroomApp />
      </ShowroomProvider>
    </ErrorBoundary>
  );
}
