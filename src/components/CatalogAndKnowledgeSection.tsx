import React, { useMemo, useState } from 'react';
import { BookOpen, Download, ExternalLink, FileText, MessageCircle, Phone, Search, X } from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import type { CatalogDoc } from '../types';

export const CatalogAndKnowledgeSection: React.FC = () => {
  const { catalogs, knowledgeDocs, consultantProfile, openBookingWithPrefill } = useShowroom();
  const [viewerCatalog, setViewerCatalog] = useState<CatalogDoc | null>(null);
  const [kbQuery, setKbQuery] = useState('');
  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  const filteredKb = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return knowledgeDocs;
    return knowledgeDocs.filter(
      (docItem) =>
        docItem.title.toLowerCase().includes(q) ||
        docItem.category.toLowerCase().includes(q) ||
        docItem.content.toLowerCase().includes(q)
    );
  }, [knowledgeDocs, kbQuery]);

  const isLocalPdf = (url: string) => url.startsWith('/uploads/') || url.toLowerCase().endsWith('.pdf');

  return (
    <section id="catalogs" className="py-16 sm:py-20 border-t border-zinc-200 dark:border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* PDF Electronic Catalogs */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
                06. PDF 電子型錄中心
              </p>
              <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                原廠電子型錄線上瀏覽
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                支援管理員於後台直接上傳最新 PDF 型錄檔案，點擊即可在網頁內直接預覽或下載儲存至 iPhone。
              </p>
            </div>

            <div className="space-y-3">
              {catalogs.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#EB0A1E]/10 text-[#EB0A1E] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {cat.vehicleName} · {cat.modelYear || '依型錄標示'} · {cat.fileSizeLabel} ·{' '}
                          <span className={cat.verificationStatus === 'pending_review' ? 'text-amber-500 font-medium' : 'text-emerald-600 dark:text-emerald-400 font-medium'}>
                            {cat.verificationStatus === 'pending_review' ? '待顧問覆核' : '已核對官方型錄'}
                          </span>
                        </p>
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {cat.title}
                        </h3>
                      </div>
                    </div>
                  </div>

                  {cat.summaryText && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-3">
                      {cat.summaryText}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    {isLocalPdf(cat.fileUrl) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setViewerCatalog(cat)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:opacity-90 transition-opacity"
                        >
                          線上瀏覽 PDF
                        </button>
                        <a
                          href={cat.fileUrl}
                          download
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>下載型錄</span>
                        </a>
                      </>
                    ) : (
                      <a
                        href={cat.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <span>開啟台灣官方電子型錄</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Searchable AI Knowledge Base */}
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
                  07. AI 可檢索專屬汽車知識庫
                </p>
                <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                  技師與顧問實務知識檔案
                </h2>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={kbQuery}
                  onChange={(e) => setKbQuery(e.target.value)}
                  placeholder="搜尋知識庫..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#EB0A1E]"
                />
              </div>
            </div>

            <div className="space-y-3">
              {filteredKb.map((docItem) => (
                <article
                  key={docItem.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <BookOpen className="w-3.5 h-3.5 text-[#EB0A1E]" />
                      <span>{docItem.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{docItem.sourceLabel}</span>
                    </div>
                    {docItem.sourceUrl && (
                      <a
                        href={docItem.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-zinc-500 hover:text-[#EB0A1E] inline-flex items-center gap-1"
                      >
                        <span>來源</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                    {docItem.title}
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                    {docItem.content}
                  </p>
                </article>
              ))}
              {filteredKb.length === 0 && (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800">
                  查無符合「{kbQuery}」的知識庫條目。
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Direct CTA Bar */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300">
            想索取完整紙本／電子規配表或預約實車賞車體驗？歡迎隨時聯繫 {consultantProfile.advisorName}：
          </p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={consultantProfile.lineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#06C755] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>LINE 索取型錄與報價</span>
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

      {/* Embedded PDF Viewer Modal */}
      {viewerCatalog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={viewerCatalog.title}
        >
          <div className="w-full max-w-5xl h-[92dvh] sm:h-[88vh] rounded-2xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {viewerCatalog.title}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {viewerCatalog.vehicleName} · {viewerCatalog.fileSizeLabel}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={viewerCatalog.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <span>新分頁開啟</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setViewerCatalog(null)}
                  className="min-h-[38px] min-w-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-300"
                  aria-label="關閉型錄瀏覽"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              src={viewerCatalog.fileUrl}
              title={viewerCatalog.title}
              className="flex-1 w-full bg-zinc-100 dark:bg-zinc-900"
            />
          </div>
        </div>
      )}
    </section>
  );
};
