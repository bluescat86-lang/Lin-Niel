import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Phone,
  Send,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import { WebsiteQrShareCard } from './WebsiteQrShareCard';
import type { LeadSubmission } from '../types';

export const ConsultantAndBookingSection: React.FC = () => {
  const { vehicles, consultantProfile, bookingPrefill, submitLead } = useShowroom();

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [lineId, setLineId] = useState('');
  const [inquiryType, setInquiryType] = useState<LeadSubmission['inquiryType']>('預約賞車試乘');
  const [vehicleName, setVehicleName] = useState(vehicles[0]?.name || 'COROLLA CROSS');
  const [trimName, setTrimName] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedLine, setCopiedLine] = useState(false);
  const [showIphoneGuide, setShowIphoneGuide] = useState(false);
  const [portraitFailed, setPortraitFailed] = useState(false);

  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  useEffect(() => {
    setPortraitFailed(false);
  }, [consultantProfile.portraitUrl]);

  useEffect(() => {
    if (!bookingPrefill) return;
    if (bookingPrefill.vehicleName) setVehicleName(bookingPrefill.vehicleName);
    if (bookingPrefill.trimName) setTrimName(bookingPrefill.trimName);
    if (bookingPrefill.inquiryType) setInquiryType(bookingPrefill.inquiryType);
    if (bookingPrefill.notes) setNotes(bookingPrefill.notes);
    setSubmittedId(null);
  }, [bookingPrefill]);

  const handleCopyLineId = async () => {
    try {
      await navigator.clipboard.writeText(consultantProfile.lineId);
      setCopiedLine(true);
      setTimeout(() => setCopiedLine(false), 2000);
    } catch {
      // Clipboard not permitted
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setSubmitting(true);

    try {
      const id = await submitLead({
        customerName,
        phone,
        lineId,
        inquiryType,
        vehicleName,
        trimName,
        preferredDate,
        notes,
      });
      setSubmittedId(id);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '送出失敗，請直接透過 LINE 或電話聯繫。');
    } finally {
      setSubmitting(false);
    }
  };

  const lineShareUrl = `https://line.me/R/msg/text/?${encodeURIComponent(
    `您好${consultantProfile.advisorName}顧問，我想諮詢【${inquiryType}】\n感興趣車款：${vehicleName}${trimName ? ` (${trimName})` : ''}\n稱呼：${customerName || '準車主'}\n聯絡電話：${phone || '待補'}\n期望時間：${preferredDate || '彈性'}\n備註：${notes || '請協助提供最新專案報價'}`
  )}`;

  return (
    <section id="consultant-booking" className="py-14 sm:py-20 border-t border-zinc-200 dark:border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        {/* Consultant Bio & Career Experience */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Portrait */}
          <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-900 relative min-h-[340px] sm:min-h-[380px]">
            {!portraitFailed && consultantProfile.portraitUrl ? (
              <img
                src={consultantProfile.portraitUrl}
                alt={`${consultantProfile.advisorName}｜${consultantProfile.branch}`}
                referrerPolicy="no-referrer"
                onError={() => setPortraitFailed(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black text-zinc-300 font-bold text-lg">
                {consultantProfile.advisorName}｜{consultantProfile.branch}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-6 space-y-1">
              <p className="text-xs font-medium text-[#EB0A1E] tracking-wider">
                {consultantProfile.branch}
              </p>
              <h2 className="text-2xl font-bold text-white">
                {consultantProfile.advisorName} {consultantProfile.advisorEnglish}
              </h2>
              <p className="text-xs text-zinc-300">
                {consultantProfile.careerHistory.map((c) => c.role).join(' · ')}
              </p>
            </div>
          </div>

          {/* Career Timeline & Direct Contact */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6 min-w-0">
            <div className="space-y-4">
              <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
                08. 專屬銷售顧問資歷與聯絡方式
              </p>
              <h3 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 text-balance">
                {consultantProfile.bioHeadline}
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {consultantProfile.bioSummary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {consultantProfile.careerHistory.map((step, idx) => (
                  <div
                    key={`${step.role}-${idx}`}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-4 space-y-1.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono-nums font-semibold text-[#EB0A1E]">
                        0{idx + 1}.
                      </span>
                      <span className="truncate">{step.period}</span>
                    </div>
                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>{step.role}</span>
                    </h4>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {step.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Direct Contact Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <a
                href={phoneHref}
                className="min-h-[54px] px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] hover:border-[#EB0A1E] flex items-center gap-3 transition-colors min-w-0"
              >
                <Phone className="w-4 h-4 text-[#EB0A1E] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">直撥顧問手機</p>
                  <p className="text-sm font-mono-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {consultantProfile.phone}
                  </p>
                </div>
              </a>

              <div className="min-h-[54px] px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] flex items-center justify-between gap-2 min-w-0">
                <a
                  href={consultantProfile.lineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 min-w-0 hover:opacity-80"
                >
                  <MessageCircle className="w-4 h-4 text-[#06C755] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">LINE 官方直連</p>
                    <p className="text-sm font-mono-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      ID：{consultantProfile.lineId}
                    </p>
                  </div>
                </a>
                <button
                  type="button"
                  onClick={handleCopyLineId}
                  aria-label="複製 LINE ID"
                  className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 shrink-0"
                >
                  {copiedLine ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <a
                href={consultantProfile.messengerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[54px] px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] hover:border-[#EB0A1E] flex items-center justify-between gap-2 transition-colors min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Facebook Messenger</p>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    私訊{consultantProfile.advisorName}
                  </p>
                </div>
                <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
              </a>
            </div>
          </div>
        </div>

        {/* Booking Form + iPhone No-Install Deployment Guide */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 sm:p-8 space-y-6 min-w-0">
            <div className="space-y-1">
              <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                LINE 一鍵詢價與預約{consultantProfile.branch}賞車試乘
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                資料將加密送交管理員後台（僅限{consultantProfile.advisorName}顧問本人查閱），您亦可於送出後直接點擊開啟 LINE 傳送。
              </p>
            </div>

            {submittedId ? (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-6 space-y-4">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>已收到您的預約／詢價資料！</span>
                </div>
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  {consultantProfile.advisorName}顧問將盡快透過電話或 LINE 與您聯繫。您也可以點擊下方按鈕，立即把這份需求傳送到顧問的 LINE 加速回覆：
                </p>
                <div className="flex flex-wrap gap-3">
                  <a
                    href={consultantProfile.lineUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#06C755] text-white text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>加入 LINE 好友 ({consultantProfile.lineId})</span>
                  </a>
                  <a
                    href={lineShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2"
                  >
                    <span>直接轉傳需求到 LINE</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSubmittedId(null)}
                    className="min-h-[44px] px-4 py-2.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  >
                    再填一筆需求
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      您的稱呼 *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="例如：陳先生 / 林小姐"
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      聯絡手機 *
                    </label>
                    <input
                      type="tel"
                      required
                      minLength={6}
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="09xx-xxx-xxx"
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      您的 LINE ID（選填，方便直接傳報價單）
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={lineId}
                      onChange={(e) => setLineId(e.target.value)}
                      placeholder="方便顧問聯繫的 LINE ID"
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      諮詢項目
                    </label>
                    <select
                      value={inquiryType}
                      onChange={(e) => setInquiryType(e.target.value as LeadSubmission['inquiryType'])}
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="預約賞車試乘">預約賞車試乘</option>
                      <option value="精準報價詢價">精準報價詢價</option>
                      <option value="貸款方案評估">貸款方案評估</option>
                      <option value="配件選購諮詢">配件選購諮詢</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      感興趣車款
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={vehicleName}
                      onChange={(e) => setVehicleName(e.target.value)}
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      等級 / 車色偏好
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={trimName}
                      onChange={(e) => setTrimName(e.target.value)}
                      placeholder="例如：Hybrid 尊爵 / 雪貂白"
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      期望聯繫 / 試乘日期
                    </label>
                    <input
                      type="date"
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                      className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    補充需求（舊車估價、保險需求或精裝配備疑問）
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="歡迎寫下預算或用車需求..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                {submitError && (
                  <p className="text-xs text-[#EB0A1E]">{submitError}</p>
                )}

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? '送出中...' : '送出預約賞車 / 詢價單'}</span>
                  </button>
                  <a
                    href={lineShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-[#06C755] hover:opacity-90 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>LINE 一鍵帶入詢價</span>
                  </a>
                </div>
              </form>
            )}
          </div>

          {/* iPhone Zero-Install Cloud Deployment Guide & QR Code */}
          <div className="lg:col-span-5 space-y-5 min-w-0">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-6 space-y-5 min-w-0">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#EB0A1E] shrink-0" />
                <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  iPhone / iPad 免安裝雲端操作與加入主畫面
                </h3>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                本網站專為手機與平板瀏覽最佳化，一般客戶無需登入 Google 帳號即可賞車比價，透過 iPhone Safari 即可一鍵加入主畫面：
              </p>
              <ol className="space-y-3 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums font-bold text-[#EB0A1E]">01.</span>
                  <span>
                    使用 iPhone Safari 開啟 AI Studio 雲端公開網址（或點擊下方 QR Code／LINE 轉傳給客戶直接開啟）。
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums font-bold text-[#EB0A1E]">02.</span>
                  <span>點擊 Safari 底部「分享」圖示，往下滑選擇「加入主畫面」。</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums font-bold text-[#EB0A1E]">03.</span>
                  <span>桌面即會出現 TOYOTA NIEL AI 專屬圖示，全螢幕順暢開啟並支持離線快取瀏覽。</span>
                </li>
              </ol>

              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowIphoneGuide((p) => !p)}
                  className="text-xs font-semibold text-[#EB0A1E] hover:underline"
                >
                  {showIphoneGuide ? '收合雲端專案部署架構說明' : '檢視既有專案 toyota-niel-ai 雲端與費用保護說明'}
                </button>
                {showIphoneGuide && (
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1.5 leading-relaxed bg-zinc-50 dark:bg-zinc-900/60 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    <p>• 資料庫與管理員驗證已直接串接您的既有 Firebase 專案 <strong className="text-zinc-900 dark:text-zinc-200">toyota-niel-ai</strong>，一般訪客完全免登入瀏覽。</p>
                    <p>• 優先採用 <strong>Google AI Studio 雲端部署</strong>（於手機瀏覽器登入 AI Studio 右上角 Share / Deploy App 即可更新公開網址），完整支援 Gemini 即時搜尋、跨品牌比較與永久雲端圖片/PDF 儲存。</p>
                    <p>• 系統絕對不會在未經您同意下啟用付費方案；每日 Gemini 額度鎖定 80 次並於後台設有手動停止付費 AI 呼叫開關。</p>
                  </div>
                )}
              </div>
            </div>

            <WebsiteQrShareCard />
          </div>
        </div>
      </div>
    </section>
  );
};
