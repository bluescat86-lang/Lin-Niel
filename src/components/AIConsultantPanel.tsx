import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Database,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  Phone,
  RotateCcw,
  Search,
  Send,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import { auth } from '../lib/firebase';
import type { ChatMessage, GroundingSource } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ExtendedChatMessage extends ChatMessage {
  cached?: boolean;
  degraded?: boolean;
  degradedReason?: string;
}

const QUICK_PROMPTS = [
  'RAV4 Hybrid 跟 Honda CR-V 台灣規格與車主實測油耗差多少？',
  'Corolla Cross 汽油與油電車主實際評價、優缺點與妥善率分析',
  'bZ4X 與 Tesla Model Y 在台灣充電便利性、保險與持有成本比較',
  'Camry 2.5 Hybrid 與 Lexus ES 300h 隔音與養車成本客觀剖析',
];

const COMPETITOR_BRANDS = [
  { brand: 'Lexus', examples: ['NX 200 / NX 350h', 'ES 200 / ES 300h', 'UX 300h', 'RX 350h'] },
  { brand: 'Honda', examples: ['CR-V 1.5T', 'HR-V', 'Civic e:HEV', 'Fit e:HEV'] },
  { brand: 'Mazda', examples: ['CX-5', 'CX-60', 'Mazda3', 'CX-30'] },
  { brand: 'Mercedes-Benz', examples: ['GLC 200 / 300', 'GLA / GLB', 'C-Class', 'E-Class'] },
  { brand: 'BMW', examples: ['X1', 'X3', '3 Series', 'iX1'] },
  { brand: 'Tesla', examples: ['Model Y', 'Model 3'] },
];

export const AIConsultantPanel: React.FC = () => {
  const { vehicles, knowledgeDocs, catalogs, consultantProfile, openBookingWithPrefill } = useShowroom();
  const [mode, setMode] = useState<'chat' | 'crossbrand'>('chat');
  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  // Chat state
  const [messages, setMessages] = useState<ExtendedChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [useKnowledgeBase, setUseKnowledgeBase] = useState(true);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Cross-brand comparison state
  const [toyotaModel, setToyotaModel] = useState('RAV4 2.5 Hybrid');
  const [competitorBrand, setCompetitorBrand] = useState('Honda');
  const [competitorModel, setCompetitorModel] = useState('CR-V 1.5T');
  const [focusArea, setFocusArea] = useState('台灣售價、主被動安全、實際油耗與5年持有成本');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareOfficialUrl, setCompareOfficialUrl] = useState<string | null>(null);
  const [compareResult, setCompareResult] = useState<{
    analysis: string;
    sources: GroundingSource[];
    searchQueries: string[];
    cached?: boolean;
  } | null>(null);

  const selectedBrandExamples = useMemo(() => {
    return COMPETITOR_BRANDS.find((b) => b.brand === competitorBrand)?.examples || [];
  }, [competitorBrand]);

  // Simple client-side retrieval from Knowledge Base & Catalog summaries
  const retrieveKnowledge = (queryText: string) => {
    if (!useKnowledgeBase) return [];
    const tokens = queryText
      .toLowerCase()
      .split(/[\s,，。?？、/]+/)
      .filter((t) => t.length >= 2);

    const allDocs = [
      ...knowledgeDocs.map((k) => ({
        title: k.title,
        category: k.category,
        content: k.content,
        sourceLabel: k.sourceLabel,
      })),
      ...catalogs
        .filter((c) => c.summaryText.trim().length > 0)
        .map((c) => ({
          title: `型錄摘要：${c.title}`,
          category: '型錄摘要',
          content: c.summaryText,
          sourceLabel: c.vehicleName,
        })),
    ];

    const scored = allDocs.map((docItem) => {
      const hay = `${docItem.title} ${docItem.category} ${docItem.content}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { docItem, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const matched = scored.filter((s) => s.score > 0).slice(0, 4).map((s) => s.docItem);
    return matched.length > 0 ? matched : allDocs.slice(0, 2);
  };

  const buildCatalogSummary = () => {
    return vehicles
      .slice(0, 30)
      .map(
        (v) =>
          `- ${v.name} (${v.category} / ${v.powertrain} | 年式：${v.modelYear} | 出廠：${v.manufactureYear} | 尺碼：${v.dimensions}): ${
            v.startingPrice > 0 ? `參考起價 NT$${v.startingPrice.toLocaleString('zh-TW')}` : '待原廠確認'
          }，保固：${v.warranty}，狀態：${v.inventoryStatus}`
      )
      .join('\n');
  };

  const buildLocalDbDirectAnswer = (queryText: string, retrieved: ReturnType<typeof retrieveKnowledge>): string => {
    const tokens = queryText
      .toLowerCase()
      .split(/[\s,，。?？、/vs]+/i)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);

    const matchedVehicles = vehicles.filter((v) => {
      const hay = `${v.name} ${v.subtitle} ${v.powertrain} ${v.trims.map((t) => t.name).join(' ')}`.toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    });

    const vehicleBlock =
      matchedVehicles.length > 0
        ? matchedVehicles
            .slice(0, 4)
            .map(
              (v) =>
                `- **TOYOTA ${v.name}**（${v.modelYear}｜出廠：${v.manufactureYear}）：${
                  v.startingPrice > 0 ? `NT$ ${v.startingPrice.toLocaleString('zh-TW')} 起` : '待原廠確認'
                }｜${v.powertrain}｜尺碼：${v.dimensions}｜車源：${v.inventoryStatus}`
            )
            .join('\n')
        : '本地車款中未直接命中特定車型關鍵字，請於上方「車款總覽」挑選車型或切換「三車比較矩陣」檢視完整規配。';

    const kbBlock =
      retrieved.length > 0
        ? retrieved
            .slice(0, 3)
            .map((k) => `- **${k.title}**（來源：${k.sourceLabel}）：${k.content.slice(0, 260)}${k.content.length > 260 ? '…' : ''}`)
            .join('\n')
        : '尚無相符知識庫條目。';

    return `### 已驗證展示中心資料庫即時檢索（零 AI 呼叫）

**相符車款官方建檔資料：**
${vehicleBlock}

**專屬知識庫與型錄摘要：**
${kbBlock}

> 若需確認最新和泰月度促銷、實際成交條件或預約試乘，請直接聯繫林湧勝顧問（電話 ${consultantProfile.phone}／LINE ID：${consultantProfile.lineId}）。`;
  };

  const handleLocalDbLookup = (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;
    setErrorMsg(null);

    const userMsg: ExtendedChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
    };

    const retrieved = retrieveKnowledge(text);
    const botMsg: ExtendedChatMessage = {
      id: `m-${Date.now()}`,
      role: 'model',
      text: buildLocalDbDirectAnswer(text, retrieved),
      sources: [],
      knowledgeUsed: retrieved.map((r) => r.title),
      cached: true,
      degraded: false,
      timestamp: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    if (!overrideText) setInput('');
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
  };

  const handleSendChat = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    setErrorMsg(null);
    const userMsg: ExtendedChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!overrideText) setInput('');
    setLoading(true);

    const retrieved = retrieveKnowledge(text);
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;

      const resp = await fetch('/api/ai/consult', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: text,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          knowledgeSnippets: retrieved,
          catalogSummary: buildCatalogSummary(),
        }),
      });

      const data = (await resp.json()) as {
        reply?: string;
        sources?: GroundingSource[];
        searchQueries?: string[];
        cached?: boolean;
        degraded?: boolean;
        degradedReason?: string;
        error?: string;
      };

      if (resp.status === 429 && !data.reply) {
        const botFallback: ExtendedChatMessage = {
          id: `m-${Date.now()}`,
          role: 'model',
          text: buildLocalDbDirectAnswer(text, retrieved),
          sources: [],
          knowledgeUsed: retrieved.map((r) => r.title),
          degraded: true,
          degradedReason: '即時 Google Search 目前達配額或速率限制 (HTTP 429)，已自動切換為展示中心已驗證本地資料庫。',
          timestamp: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, botFallback]);
        setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
        return;
      }

      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'AI 服務暫時無法回應');
      }

      const botMsg: ExtendedChatMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: data.reply,
        sources: data.sources || [],
        searchQueries: data.searchQueries || [],
        knowledgeUsed: retrieved.map((r) => r.title),
        cached: Boolean(data.cached),
        degraded: Boolean(data.degraded),
        degradedReason: data.degradedReason,
        timestamp: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, botMsg]);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI 查詢失敗，請稍後再試或改按「僅查本地資料庫」。');
    } finally {
      setLoading(false);
    }
  };

  const handleCrossBrandCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (compareLoading) return;
    setCompareError(null);
    setCompareOfficialUrl(null);
    setCompareLoading(true);

    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const resp = await fetch('/api/ai/cross-brand-compare', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          toyotaModel,
          competitorBrand,
          competitorModel,
          focus: focusArea,
        }),
      });
      const data = (await resp.json()) as {
        analysis?: string;
        sources?: GroundingSource[];
        searchQueries?: string[];
        cached?: boolean;
        officialSiteUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.analysis) {
        if (data.officialSiteUrl) {
          setCompareOfficialUrl(data.officialSiteUrl);
        }
        throw new Error(data.error || '跨品牌比較失敗');
      }
      setCompareResult({
        analysis: data.analysis,
        sources: data.sources || [],
        searchQueries: data.searchQueries || [],
        cached: Boolean(data.cached),
      });
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : '跨品牌比較發生異常');
    } finally {
      setCompareLoading(false);
    }
  };

  return (
    <section id="ai-consultant" className="py-14 sm:py-20 border-t border-zinc-200 dark:border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
              04. Gemini AI 智慧購車顧問 · Google Search 即時查證
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 text-balance">
              結合原廠資料庫與即時網路搜尋的 AI 購車模式
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              優先比對台灣 Toyota 官方網站與顧問知識庫，清楚區分原廠數據與車主實際油耗／市場口碑，並附上真實搜尋來源連結。
            </p>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`min-h-[40px] px-3 sm:px-4 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                mode === 'chat'
                  ? 'bg-white dark:bg-[#1E2025] text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>AI 智慧搜尋對話</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('crossbrand')}
              className={`min-h-[40px] px-3 sm:px-4 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                mode === 'crossbrand'
                  ? 'bg-white dark:bg-[#1E2025] text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span>跨品牌客觀比較</span>
            </button>
          </div>
        </div>

        {mode === 'chat' ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] overflow-hidden">
            {/* Search-first toolbar */}
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/60">
              <div className="flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-200">
                  <Globe className="w-3.5 h-3.5 text-[#EB0A1E]" />
                  Google Search Grounding 已啟用
                </span>
                <span aria-hidden="true">·</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={useKnowledgeBase}
                    onChange={(e) => setUseKnowledgeBase(e.target.checked)}
                    className="accent-[#EB0A1E] w-3.5 h-3.5"
                  />
                  <span>同步檢索專屬汽車知識庫 ({knowledgeDocs.length})</span>
                </label>
              </div>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    setErrorMsg(null);
                  }}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>開啟新對話</span>
                </button>
              )}
            </div>

            {/* Conversation viewport */}
            <div className="p-5 sm:p-6 space-y-6 min-h-[340px] max-h-[580px] overflow-y-auto">
              {messages.length === 0 ? (
                <div className="py-6 space-y-6">
                  <div className="max-w-2xl space-y-2">
                    <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                      想了解哪款車的台灣最新規配、車主真實油耗或跨品牌比較？
                    </h3>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      支援多輪追問，例如先問「RAV4 油電與汽油差異」，再接著追問「如果一年只開一萬公里划算嗎？」。
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSendChat(q)}
                        className="text-left p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 hover:border-[#EB0A1E]/60 transition-colors flex items-center justify-between gap-3 group"
                      >
                        <span className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                          {q}
                        </span>
                        <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-[#EB0A1E] shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-3xl w-full rounded-2xl p-4 sm:p-5 ${
                        msg.role === 'user'
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 sm:w-auto sm:min-w-[240px]'
                          : 'bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] opacity-80">
                        <span className="font-semibold flex items-center gap-1.5">
                          <span>
                            {msg.role === 'user'
                              ? '您的提問'
                              : msg.degraded
                                ? '已驗證本地／Firestore 資料庫（即時搜尋暫停）'
                                : msg.cached
                                  ? '快取／本地已驗證資料庫回覆（0 AI 消耗）'
                                  : 'TOYOTA NIEL AI 顧問（含即時查證）'}
                          </span>
                        </span>
                        <span className="font-mono-nums">{msg.timestamp}</span>
                      </div>

                      {msg.degraded && (
                        <div className="mb-3 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-600 dark:text-amber-400 flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            {msg.degradedReason || '即時搜尋暫時無法使用，已自動切換為展示中心已驗證本地資料庫。'}
                          </span>
                        </div>
                      )}

                      {msg.role === 'user' ? (
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                      ) : (
                        <div className="space-y-4">
                          <MarkdownRenderer content={msg.text} />

                          {msg.knowledgeUsed && msg.knowledgeUsed.length > 0 && (
                            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                              <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                                <BookOpen className="w-3.5 h-3.5 text-[#EB0A1E]" />
                                已引用知識庫：
                              </span>
                              <span>{msg.knowledgeUsed.join(' · ')}</span>
                            </div>
                          )}

                          {msg.sources && msg.sources.length > 0 && (
                            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                                Google 搜尋真實資料來源 ({msg.sources.length})
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {msg.sources.slice(0, 6).map((src) => (
                                  <a
                                    key={src.url}
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B0C0E] hover:border-[#EB0A1E] text-xs text-zinc-700 dark:text-zinc-300 transition-colors"
                                  >
                                    <span className="truncate">{src.title}</span>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}

              {loading && (
                <div className="flex items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800">
                  <Loader2 className="w-4 h-4 animate-spin text-[#EB0A1E]" />
                  <span>正在檢索專屬知識庫並透過 Google Search 查證台灣最新官方與車評資料...</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-4 rounded-xl border border-[#EB0A1E]/40 bg-[#EB0A1E]/10 text-sm text-[#EB0A1E]">
                  {errorMsg}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input bar with zero-cost Local DB Lookup + Gemini Grounded Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="p-3 sm:p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="輸入任何車款比較、油耗評價、養車成本或配備疑問..."
                maxLength={2500}
                className="flex-1 min-w-[200px] min-h-[46px] px-3.5 sm:px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#EB0A1E]"
              />
              <button
                type="button"
                disabled={loading || !input.trim()}
                onClick={() => handleLocalDbLookup()}
                title="直接從本地／Firestore 資料庫檢索，不呼叫 Gemini API"
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141619] hover:border-[#EB0A1E] disabled:opacity-50 text-zinc-800 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Database className="w-4 h-4 text-[#EB0A1E]" />
                <span>僅查本地庫 (免費)</span>
              </button>
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="min-h-[46px] px-4 sm:px-5 py-2.5 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>即時 AI 搜尋</span>
              </button>
            </form>
          </div>
        ) : (
          /* Cross-Brand Comparison Tool */
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 sm:p-6 space-y-6">
            <form onSubmit={handleCrossBrandCompare} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-3 space-y-1.5 min-w-0">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Toyota 車款
                </label>
                <select
                  value={toyotaModel}
                  onChange={(e) => setToyotaModel(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.name}>
                      TOYOTA {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1.5 min-w-0">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  競品品牌
                </label>
                <select
                  value={competitorBrand}
                  onChange={(e) => {
                    const nextBrand = e.target.value;
                    setCompetitorBrand(nextBrand);
                    const firstExample = COMPETITOR_BRANDS.find((b) => b.brand === nextBrand)?.examples[0];
                    if (firstExample) setCompetitorModel(firstExample);
                  }}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                >
                  {COMPETITOR_BRANDS.map((b) => (
                    <option key={b.brand} value={b.brand}>
                      {b.brand}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1.5 min-w-0">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  競品車型（可自行輸入）
                </label>
                <input
                  type="text"
                  list="competitor-models-list"
                  value={competitorModel}
                  onChange={(e) => setCompetitorModel(e.target.value)}
                  placeholder="例如 CR-V 1.5T、NX 200..."
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                />
                <datalist id="competitor-models-list">
                  {selectedBrandExamples.map((ex) => (
                    <option key={ex} value={ex} />
                  ))}
                </datalist>
              </div>

              <div className="md:col-span-3 min-w-0">
                <button
                  type="submit"
                  disabled={compareLoading}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  {compareLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
                  <span>{compareLoading ? '即時搜尋分析中...' : '啟動跨品牌分析'}</span>
                </button>
              </div>

              <div className="md:col-span-12 space-y-1.5 min-w-0">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  比較關注重點（選填）
                </label>
                <input
                  type="text"
                  value={focusArea}
                  onChange={(e) => setFocusArea(e.target.value)}
                  className="w-full min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </form>

            {compareError && (
              <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs sm:text-sm text-amber-700 dark:text-amber-300 space-y-2">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#EB0A1E]" />
                  <span>{compareError}</span>
                </div>
                {compareOfficialUrl && (
                  <a
                    href={compareOfficialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#EB0A1E] underline"
                  >
                    <span>直接開啟 {competitorBrand} 台灣官方網站查閱規格</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {compareResult && (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                    TOYOTA {toyotaModel} vs {competitorBrand} {competitorModel} 客觀深度剖析
                  </h3>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {compareResult.cached ? '命中伺服器快取（0 API 消耗）' : 'Google Search 即時查證'}
                  </span>
                </div>
                <MarkdownRenderer content={compareResult.analysis} />
                {compareResult.sources.length > 0 && (
                  <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                    <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      查證資訊來源 ({compareResult.sources.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {compareResult.sources.slice(0, 6).map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0B0C0E] hover:border-[#EB0A1E] text-xs text-zinc-700 dark:text-zinc-300"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick Real-Human Escalation Bar */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300">
            需要確認最新和泰當月配額、實際現金與精裝優惠？歡迎直接轉由 <strong className="text-zinc-900 dark:text-white">{consultantProfile.advisorName}</strong>（{consultantProfile.branch}）一對一服務：
          </p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={consultantProfile.lineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#06C755] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>LINE 一鍵詢價</span>
            </a>
            <a
              href={phoneHref}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-mono-nums text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 hover:border-[#EB0A1E] whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 text-[#EB0A1E]" />
              <span>{consultantProfile.phone}</span>
            </a>
            <button
              type="button"
              onClick={() => openBookingWithPrefill({ inquiryType: '預約賞車試乘' })}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
            >
              預約賞車試乘
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
