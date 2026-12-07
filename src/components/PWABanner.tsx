import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS && variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#EB0A1E]" />
          <span>iPhone 免安裝設定</span>
        </button>
        {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 text-[#EB0A1E]" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 text-[#EB0A1E]" />
        )}
        <span>{isInstallable ? '安裝購車中心 App' : '加入 iPhone 主畫面'}</span>
      </button>
      {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
    </>
  );
};

const IOSInstallModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    role="dialog"
    aria-modal="true"
    aria-label="iPhone 加入主畫面指引"
  >
    <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
          免安裝加入 iPhone 主畫面
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          aria-label="關閉"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <ol className="space-y-2.5 text-sm text-zinc-600 dark:text-zinc-300">
        <li>1. 請使用 iPhone <strong>Safari</strong> 開啟本網站。</li>
        <li>2. 點擊底部工具列的 <strong>分享</strong> 圖示（方框向上箭頭）。</li>
        <li>3. 向下滑動並點選 <strong>「加入主畫面」</strong>，即可免安裝 App Store 直接使用。</li>
      </ol>
      <button
        type="button"
        onClick={onClose}
        className="w-full min-h-[44px] rounded-xl bg-[#EB0A1E] text-white text-sm font-semibold"
      >
        我知道了
      </button>
    </div>
  </div>
);

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>目前處於離線模式，顯示快取車款資料</span>
    </div>
  );
};
