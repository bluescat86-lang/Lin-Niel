import React, { useMemo, useState } from 'react';
import { Check, MessageCircle, Phone, Plus, RotateCcw, ShoppingBag } from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';

const ACC_CATEGORIES = ['全部', '安全科技', '影音導航', '內裝防護', '外觀空力', '充電與便利'] as const;

export const AccessoryBuilder: React.FC = () => {
  const {
    accessories,
    consultantProfile,
    selectedAccessoryIds,
    toggleAccessoryId,
    clearAccessories,
    openBookingWithPrefill,
  } = useShowroom();

  const [categoryFilter, setCategoryFilter] = useState<string>('全部');
  const phoneHref = `tel:${consultantProfile.phone.replace(/[^0-9+]/g, '')}`;

  const filtered = useMemo(() => {
    if (categoryFilter === '全部') return accessories;
    return accessories.filter((a) => a.category === categoryFilter);
  }, [accessories, categoryFilter]);

  const selectedItems = useMemo(
    () => accessories.filter((a) => selectedAccessoryIds.includes(a.id)),
    [accessories, selectedAccessoryIds]
  );

  const knownSubtotal = selectedItems.reduce((sum, item) => sum + (item.price > 0 ? item.price : 0), 0);
  const hasQuotePendingItems = selectedItems.some((item) => item.price === 0);

  const accessorySummaryText = selectedItems
    .map((item) => `${item.name}（${item.price > 0 ? `NT$${item.price.toLocaleString('zh-TW')}` : '依車型報價'}）`)
    .join('、');

  const handleSendAccessoryQuote = () => {
    openBookingWithPrefill({
      inquiryType: '配件選購諮詢',
      notes: `我已勾選以下汽車配件項目，請協助搭配車型報價：${accessorySummaryText}`,
    });
  };

  const lineAccessoryUrl = `https://line.me/R/msg/text/?${encodeURIComponent(
    selectedItems.length > 0
      ? `您好${consultantProfile.advisorName}顧問，我勾選了以下配件希望報價：\n${accessorySummaryText}`
      : `您好${consultantProfile.advisorName}顧問，我想諮詢 Toyota 精裝配件與影音升級方案。`
  )}`;

  return (
    <section id="accessories" className="py-14 sm:py-20 border-t border-zinc-200 dark:border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#EB0A1E]">
              03. 圖像式汽車配件選購
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 text-balance">
              自由勾選實用配備，打造專屬透明菜單
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              所有配件皆支援由管理員後台更新價格與實裝照片，點選項目即可即時彙整成詢價清單。
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {ACC_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-white dark:bg-[#1E2025] text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Visual Accessory Cards */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
            {filtered.map((item) => {
              const selected = selectedAccessoryIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className={`group rounded-2xl border overflow-hidden bg-white dark:bg-[#141619] transition-all flex flex-col justify-between min-w-0 ${
                    selected
                      ? 'border-[#EB0A1E] ring-1 ring-[#EB0A1E]'
                      : 'border-zinc-200 dark:border-zinc-800 hover:-translate-y-0.5'
                  }`}
                >
                  <div>
                    <div className="aspect-[4/3] bg-zinc-900 overflow-hidden relative">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3">
                        <div className="flex items-center gap-2 text-xs text-zinc-200">
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.packageTier}</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-5 space-y-2">
                      <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.name}
                      </h3>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {item.description}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-500 pt-1">
                        適用：{item.compatibleModels.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3 border-t border-zinc-100 dark:border-zinc-800/80">
                    <span className="text-sm font-semibold font-mono-nums text-zinc-900 dark:text-zinc-100">
                      {item.price > 0
                        ? `NT$ ${item.price.toLocaleString('zh-TW')}`
                        : '依車型專案報價'}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleAccessoryId(item.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[#EB0A1E] text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {selected ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{selected ? '已加入清單' : '加入選配'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky Selection Summary */}
          <div className="lg:col-span-4 lg:sticky lg:top-20 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-6 space-y-5 min-w-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[#EB0A1E]" />
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  我的配件選購清單 ({selectedItems.length})
                </h3>
              </div>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={clearAccessories}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>清空</span>
                </button>
              )}
            </div>

            {selectedItems.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 py-6 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
                尚未選擇任何配件。請從左側點選「加入選配」。
              </p>
            ) : (
              <>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-72 overflow-y-auto">
                  {selectedItems.map((item) => (
                    <li key={item.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {item.name}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {item.category} · {item.packageTier}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleAccessoryId(item.id)}
                        className="text-xs text-zinc-500 hover:text-[#EB0A1E] shrink-0"
                      >
                        移除
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-zinc-600 dark:text-zinc-400">已定價配件小計</span>
                    <span className="font-mono-nums font-bold text-zinc-900 dark:text-zinc-100">
                      NT$ {knownSubtotal.toLocaleString('zh-TW')}
                    </span>
                  </div>
                  {hasQuotePendingItems && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      部分項目標示為「依車型專案報價」，送出後將由{consultantProfile.advisorName}顧問提供整體優惠合計。
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSendAccessoryQuote}
                  className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] text-white text-sm font-semibold transition-colors"
                >
                  一鍵帶入配件清單預約報價
                </button>
              </>
            )}

            <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 grid grid-cols-2 gap-2">
              <a
                href={lineAccessoryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#06C755] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>LINE 配件詢價</span>
              </a>
              <a
                href={phoneHref}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-1.5 hover:border-[#EB0A1E] whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-[#EB0A1E] shrink-0" />
                <span>電話諮詢</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
