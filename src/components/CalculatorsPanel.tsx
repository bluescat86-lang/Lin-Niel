import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Fuel, MessageCircle, Phone, Zap } from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';

export const CalculatorsPanel: React.FC = () => {
  const { vehicles, consultantProfile, financePresetPrice, openBookingWithPrefill } = useShowroom();
  const [activeTab, setActiveTab] = useState<'loan' | 'tco'>('loan');
  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  // Loan calculator state
  const [carPrice, setCarPrice] = useState<number>(850000);
  const [downPaymentPercent, setDownPaymentPercent] = useState<number>(20);
  const [loanTermMonths, setLoanTermMonths] = useState<number>(60);
  const [annualRate, setAnnualRate] = useState<number>(2.5);

  useEffect(() => {
    if (financePresetPrice && financePresetPrice > 0) {
      setCarPrice(financePresetPrice);
      setActiveTab('loan');
    }
  }, [financePresetPrice]);

  const downPaymentAmount = Math.round((carPrice * downPaymentPercent) / 100);
  const loanPrincipal = Math.max(0, carPrice - downPaymentAmount);

  const loanSummary = useMemo(() => {
    if (loanPrincipal <= 0) {
      return { monthly: 0, totalPayment: 0, totalInterest: 0 };
    }
    if (annualRate <= 0) {
      const monthly = Math.round(loanPrincipal / loanTermMonths);
      return {
        monthly,
        totalPayment: loanPrincipal,
        totalInterest: 0,
      };
    }
    const monthlyRate = annualRate / 100 / 12;
    const factor = Math.pow(1 + monthlyRate, loanTermMonths);
    const monthlyExact = (loanPrincipal * monthlyRate * factor) / (factor - 1);
    const monthly = Math.round(monthlyExact);
    const totalPayment = monthly * loanTermMonths;
    const totalInterest = Math.max(0, totalPayment - loanPrincipal);
    return { monthly, totalPayment, totalInterest };
  }, [loanPrincipal, annualRate, loanTermMonths]);

  // 4-Powertrain 5-Year TCO state
  const [annualKm, setAnnualKm] = useState<number>(15000);
  const [gasPrice, setGasPrice] = useState<number>(30.5);
  const [electricityPrice, setElectricityPrice] = useState<number>(4.5);
  const [evTaxExemptYears, setEvTaxExemptYears] = useState<number>(5);

  const tcoData = useMemo(() => {
    const years = 5;
    const totalKm = annualKm * years;

    // Representative Taiwan reference efficiencies (editable assumptions clearly stated)
    const scenarios = [
      {
        key: 'ice',
        label: '汽油車 (ICE)',
        sub: '例：1.8L–2.0L 汽油（參考油耗 14.5 km/L）',
        energyCost5Y: Math.round((totalKm / 14.5) * gasPrice),
        tax5Y: (11230 + 6180) * years, // 1801-2400cc or 1201-1800cc ref (11920-17410; use 1.8L 11920 -> 7120+4800=11920)
        // Use accurate 1,201-1,800cc: 牌照7120 + 燃料4800 = 11,920/年 (Corolla Cross 1.8L)
        maintenance5Y: 42000,
      },
      {
        key: 'hev',
        label: '油電混合 (Hybrid)',
        sub: '例：1.8L–2.5L Hybrid（參考油耗 21.5 km/L）',
        energyCost5Y: Math.round((totalKm / 21.5) * gasPrice),
        tax5Y: 11920 * years,
        maintenance5Y: 40000,
      },
      {
        key: 'phev',
        label: '插電式油電 (PHEV)',
        sub: '例：70% 純電通勤＋30% 油電長途',
        energyCost5Y: Math.round(
          ((totalKm * 0.7) / 6.0) * electricityPrice + ((totalKm * 0.3) / 22.0) * gasPrice
        ),
        tax5Y: 17410 * years, // 2.0L 級距 11230+6180=17410
        maintenance5Y: 38000,
      },
      {
        key: 'bev',
        label: '純電車 (BEV)',
        sub: '例：bZ4X（參考電耗 6.2 km/kWh，含混合家充/快充）',
        energyCost5Y: Math.round((totalKm / 6.2) * electricityPrice),
        tax5Y: Math.max(0, years - evTaxExemptYears) * 11230, // 免稅期後依馬達馬力級距估算
        maintenance5Y: 18000,
      },
    ].map((s) => ({
      ...s,
      total5Y: s.energyCost5Y + s.tax5Y + s.maintenance5Y,
    }));

    const maxTotal = Math.max(...scenarios.map((s) => s.total5Y), 1);
    return { scenarios, maxTotal };
  }, [annualKm, gasPrice, electricityPrice, evTaxExemptYears]);

  const vehiclesWithPrice = vehicles.filter((v) => v.startingPrice > 0);

  return (
    <section id="calculators" className="py-14 sm:py-20 border-t border-zinc-200 dark:border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
              05. 智慧購車財務試算與四種動力成本比較
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 text-balance">
              貸款月付、零利率試算與 5 年持有成本分析
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              先算清資金規劃與每年里程下的能源、稅金及保養支出，做出最理性不後悔的動力選擇。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('loan')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'loan'
                  ? 'bg-white dark:bg-[#1E2025] text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Calculator className="w-3.5 h-3.5 shrink-0" />
              <span>貸款與零利率試算</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tco')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'tco'
                  ? 'bg-white dark:bg-[#1E2025] text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span>汽油 / 油電 / PHEV / 純電成本</span>
            </button>
          </div>
        </div>

        {activeTab === 'loan' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Inputs */}
            <div className="lg:col-span-7 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 sm:p-6 space-y-6 min-w-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 min-w-0">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    車輛成交參考總價（新台幣）
                  </label>
                  <input
                    type="number"
                    min={100000}
                    max={20000000}
                    step={10000}
                    value={carPrice}
                    onChange={(e) => setCarPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    快速套用已知車型起價
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0) setCarPrice(val);
                    }}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="">選擇車款帶入參考車價...</option>
                    {vehiclesWithPrice.map((v) => (
                      <option key={v.id} value={v.startingPrice}>
                        {v.name} — NT$ {v.startingPrice.toLocaleString('zh-TW')}
                      </option>
                    ))}
                    <option value={1000000}>100 萬預算試算</option>
                    <option value={1200000}>120 萬預算試算</option>
                    <option value={1500000}>150 萬預算試算</option>
                  </select>
                </div>
              </div>

              {/* Down payment */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-zinc-600 dark:text-zinc-400">頭期款比例</span>
                  <span className="font-mono-nums font-semibold text-zinc-900 dark:text-zinc-100">
                    {downPaymentPercent}%（NT$ {downPaymentAmount.toLocaleString('zh-TW')}）
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={70}
                  step={5}
                  value={downPaymentPercent}
                  onChange={(e) => setDownPaymentPercent(Number(e.target.value))}
                  className="w-full accent-[#EB0A1E]"
                />
              </div>

              {/* Term */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                  分期期數
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[12, 24, 36, 48, 60, 72].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setLoanTermMonths(m)}
                      className={`min-h-[40px] rounded-xl border text-xs font-mono-nums font-medium transition-colors ${
                        loanTermMonths === m
                          ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                      }`}
                    >
                      {m} 期
                    </button>
                  ))}
                </div>
              </div>

              {/* Interest Rate + 0% Preset */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-zinc-600 dark:text-zinc-400">
                    預估年利率 (%)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAnnualRate(0)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                        annualRate === 0
                          ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                          : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-[#EB0A1E]'
                      }`}
                    >
                      套用 0 利率方案
                    </button>
                    <span className="font-mono-nums font-semibold text-zinc-900 dark:text-zinc-100">
                      {annualRate.toFixed(2)}%
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.1}
                  value={annualRate}
                  onChange={(e) => setAnnualRate(Number(e.target.value))}
                  className="w-full accent-[#EB0A1E]"
                />
              </div>
            </div>

            {/* Result Card */}
            <div className="lg:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 sm:p-6 flex flex-col justify-between gap-6 min-w-0">
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    預估每月應繳月付金（{loanTermMonths} 期）
                  </p>
                  <p className="text-3xl sm:text-4xl font-bold font-mono-nums text-[#EB0A1E] mt-1">
                    NT$ {loanSummary.monthly.toLocaleString('zh-TW')}
                  </p>
                </div>

                <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-800 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">頭期款</span>
                    <span className="font-mono-nums font-medium text-zinc-900 dark:text-zinc-100">
                      NT$ {downPaymentAmount.toLocaleString('zh-TW')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">貸款本金</span>
                    <span className="font-mono-nums font-medium text-zinc-900 dark:text-zinc-100">
                      NT$ {loanPrincipal.toLocaleString('zh-TW')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">總利息支出</span>
                    <span className="font-mono-nums font-medium text-zinc-900 dark:text-zinc-100">
                      NT$ {loanSummary.totalInterest.toLocaleString('zh-TW')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">本息總計</span>
                    <span className="font-mono-nums font-bold text-zinc-900 dark:text-zinc-100">
                      NT$ {loanSummary.totalPayment.toLocaleString('zh-TW')}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  註：本試算為本息平均攤還參考值；Toyota 各車型當月零利率額度、低月付或企業長租專案，請洽{consultantProfile.advisorName}顧問核對和泰融資最新條件。
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    openBookingWithPrefill({
                      inquiryType: '貸款方案評估',
                      notes: `我想評估總價 NT$${carPrice.toLocaleString('zh-TW')}、頭款 ${downPaymentPercent}%、${loanTermMonths} 期（參考利率 ${annualRate}%）的實際分期優惠方案。`,
                    })
                  }
                  className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                >
                  <span>預約顧問核對最新零利率專案</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`https://line.me/R/msg/text/?${encodeURIComponent(`您好${consultantProfile.advisorName}顧問，我試算總價 NT$${carPrice.toLocaleString('zh-TW')}、頭款 ${downPaymentPercent}%、${loanTermMonths} 期，想詢問實際零利率與月付優惠。`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-[#06C755] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>LINE 詢價</span>
                  </a>
                  <a
                    href={phoneHref}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-mono-nums text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-1.5 hover:border-[#EB0A1E] whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#EB0A1E] shrink-0" />
                    <span>電話試算</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* 4-Powertrain TCO Comparison */
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 sm:p-6 space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-600 dark:text-zinc-400">每年行駛里程</span>
                  <span className="font-mono-nums font-semibold text-zinc-900 dark:text-zinc-100">
                    {annualKm.toLocaleString('zh-TW')} km
                  </span>
                </div>
                <input
                  type="range"
                  min={5000}
                  max={40000}
                  step={1000}
                  value={annualKm}
                  onChange={(e) => setAnnualKm(Number(e.target.value))}
                  className="w-full accent-[#EB0A1E]"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <label className="text-xs text-zinc-600 dark:text-zinc-400 block">
                  95 無鉛汽油參考價 (元/公升)
                </label>
                <input
                  type="number"
                  step={0.5}
                  min={20}
                  max={50}
                  value={gasPrice}
                  onChange={(e) => setGasPrice(Math.max(10, Number(e.target.value) || 30))}
                  className="w-full min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <label className="text-xs text-zinc-600 dark:text-zinc-400 block">
                  平均充電電價 (元/度)
                </label>
                <input
                  type="number"
                  step={0.5}
                  min={1.5}
                  max={15}
                  value={electricityPrice}
                  onChange={(e) => setElectricityPrice(Math.max(1, Number(e.target.value) || 4.5))}
                  className="w-full min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <label className="text-xs text-zinc-600 dark:text-zinc-400 block">
                  電動車牌照稅免徵年數假設
                </label>
                <select
                  value={evTaxExemptYears}
                  onChange={(e) => setEvTaxExemptYears(Number(e.target.value))}
                  className="w-full min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums text-zinc-900 dark:text-zinc-100"
                >
                  <option value={5}>5 年皆享免徵參考</option>
                  <option value={3}>前 3 年免徵（後 2 年課徵）</option>
                  <option value={0}>不計入免徵優惠</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {tcoData.scenarios.map((sc) => {
                const widthPct = Math.round((sc.total5Y / tcoData.maxTotal) * 100);
                return (
                  <div
                    key={sc.key}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-5 space-y-4 min-w-0"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {sc.label}
                        </h3>
                        <Fuel className="w-4 h-4 text-[#EB0A1E] shrink-0" />
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{sc.sub}</p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">5 年預估持有總支出</p>
                      <p className="text-xl font-bold font-mono-nums text-zinc-900 dark:text-zinc-100">
                        NT$ {sc.total5Y.toLocaleString('zh-TW')}
                      </p>
                      <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden mt-2">
                        <div
                          className="h-full bg-[#EB0A1E] rounded-full transition-all duration-300"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500 dark:text-zinc-400">油資 / 電費</span>
                        <span className="font-mono-nums text-zinc-800 dark:text-zinc-200">
                          NT$ {sc.energyCost5Y.toLocaleString('zh-TW')}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500 dark:text-zinc-400">5 年牌照＋燃料稅</span>
                        <span className="font-mono-nums text-zinc-800 dark:text-zinc-200">
                          NT$ {sc.tax5Y.toLocaleString('zh-TW')}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500 dark:text-zinc-400">定期保養參考</span>
                        <span className="font-mono-nums text-zinc-800 dark:text-zinc-200">
                          NT$ {sc.maintenance5Y.toLocaleString('zh-TW')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                計算說明：以上僅比較 5 年期間之能源費用、台灣參考牌照/燃料稅及基礎定保（未計入購車價差、保險費及折舊殘值）。電動車免徵牌照稅期限依台灣財政部最新公告為準。
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={`https://line.me/R/msg/text/?${encodeURIComponent(`您好${consultantProfile.advisorName}顧問，我一年開約 ${annualKm.toLocaleString('zh-TW')} 公里，想請教油電／插電／純電實際車款建議。`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#06C755] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>LINE 諮詢動力建議</span>
                </a>
                <a
                  href={phoneHref}
                  className="min-h-[38px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-mono-nums text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5 text-[#EB0A1E]" />
                  <span>{consultantProfile.phone}</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
