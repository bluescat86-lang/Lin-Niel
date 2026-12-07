import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Copy, Download, MessageCircle, QrCode, Share2 } from 'lucide-react';

const SHARED_APP_URL = 'https://ais-pre-pptmxip2ncidehihdnaing-749546493549.asia-east1.run.app';
const FIREBASE_HOSTING_URL = 'https://toyota-niel-ai.web.app';

export const WebsiteQrShareCard: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const currentOrigin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : SHARED_APP_URL;

  const [selectedPreset, setSelectedPreset] = useState<'current' | 'shared' | 'firebase'>(() => {
    if (currentOrigin.includes('ais-pre-')) return 'shared';
    if (currentOrigin.includes('toyota-niel-ai.web.app')) return 'firebase';
    return 'shared';
  });
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const shareUrl =
    selectedPreset === 'current'
      ? currentOrigin
      : selectedPreset === 'shared'
        ? SHARED_APP_URL
        : FIREBASE_HOSTING_URL;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0B0C0E',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked on restricted context
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `toyota-niel-ai-qrcode.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'TOYOTA NIEL AI 智慧購車中心｜林湧勝 北都敦化',
          text: '台灣 Toyota 全車系比較、貸款試算、AI 購車顧問與預約賞車試乘',
          url: shareUrl,
        });
      } catch {
        // User cancelled share sheet
      }
    } else {
      void handleCopyUrl();
    }
  };

  const lineShareHref = `https://line.me/R/msg/text/?${encodeURIComponent(
    `推薦您使用「TOYOTA NIEL AI 智慧購車中心｜林湧勝 北都敦化」查看台灣全車系規配、貸款試算與預約賞車：\n${shareUrl}`
  )}`;

  return (
    <div
      className={`rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] ${
        compact ? 'p-4' : 'p-5'
      } space-y-4 min-w-0`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <QrCode className="w-4 h-4 text-[#EB0A1E] shrink-0" />
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
            客戶掃碼瀏覽 QR Code 與社群轉傳
          </h4>
        </div>
        <button
          type="button"
          onClick={handleNativeShare}
          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 shrink-0 hover:border-[#EB0A1E]"
        >
          <Share2 className="w-3 h-3" />
          <span>分享</span>
        </button>
      </div>

      {/* URL Target Selector */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedPreset('shared')}
          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
            selectedPreset === 'shared'
              ? 'bg-[#EB0A1E] text-white'
              : 'bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          AI Studio 公開網址
        </button>
        <button
          type="button"
          onClick={() => setSelectedPreset('current')}
          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
            selectedPreset === 'current'
              ? 'bg-[#EB0A1E] text-white'
              : 'bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          目前頁面網址
        </button>
        <button
          type="button"
          onClick={() => setSelectedPreset('firebase')}
          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
            selectedPreset === 'firebase'
              ? 'bg-[#EB0A1E] text-white'
              : 'bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          Firebase 網域
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="w-36 h-36 rounded-xl bg-white p-2 border border-zinc-200 shadow-sm flex items-center justify-center shrink-0">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="TOYOTA NIEL AI 網站 QR Code"
              className="w-full h-full object-contain"
            />
          ) : (
            <span className="text-[11px] text-zinc-400">產生中...</span>
          )}
        </div>

        <div className="flex-1 w-full min-w-0 space-y-2.5">
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800">
            <p className="text-[10px] text-zinc-400 mb-0.5">QR Code 對應網址</p>
            <p className="text-[11px] font-mono-nums text-zinc-800 dark:text-zinc-200 break-all">
              {shareUrl}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 hover:border-[#EB0A1E]"
            >
              {copiedUrl ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>已複製</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>複製網址</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>儲存圖檔</span>
            </button>

            <a
              href={lineShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#06C755] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>LINE 傳送</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
