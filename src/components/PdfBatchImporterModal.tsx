import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  FileText,
  FolderUp,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import { ANGLE_META, createDefaultAngleImages } from './VehicleImageGuard';
import {
  cropAndCompressImage,
  extractSinglePdfWithoutAi,
  loadLocalPhotoAsCandidate,
  type CropRectPct,
  type ExtractedPdfImageCandidate,
  type ExtractedPdfSummary,
} from '../utils/pdfClientExtractor';
import type { ImageAngle, Vehicle, VehicleImageAsset } from '../types';

interface CandidateBindingState extends ExtractedPdfImageCandidate {
  selected: boolean;
  assignedAngle: ImageAngle | 'unassigned';
  targetVehicleId: string;
  targetTrimName: string; // '__default__' or specific trim.name
}

interface PdfBatchImporterProps {
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export const PdfBatchImporter: React.FC<PdfBatchImporterProps> = ({ onNotify, onError }) => {
  const { vehicles, saveVehicle, saveCatalog, saveSyncDraft, uploadAdminFile } = useShowroom();

  const [parsing, setParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState('');
  const [uploadingBatch, setUploadingBatch] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [includeSnapshots, setIncludeSnapshots] = useState(true);
  const [filterKind, setFilterKind] = useState<'all' | 'embedded' | 'unassigned'>('all');

  const [pdfSummaries, setPdfSummaries] = useState<ExtractedPdfSummary[]>([]);
  const [rawPdfFiles, setRawPdfFiles] = useState<Record<string, File>>({});
  const [candidates, setCandidates] = useState<CandidateBindingState[]>([]);

  // Global defaults for quick binding
  const [defaultVehicleId, setDefaultVehicleId] = useState<string>(vehicles[0]?.id || 'rav4');
  const [defaultTrimName, setDefaultTrimName] = useState<string>('__default__');
  const [customModelYear, setCustomModelYear] = useState<string>('');
  const [customGeneration, setCustomGeneration] = useState<string>('');
  const [maxOutputWidth, setMaxOutputWidth] = useState<number>(1600);
  const [jpegQuality, setJpegQuality] = useState<number>(0.85);
  const [alsoSaveRawPdfs, setAlsoSaveRawPdfs] = useState<boolean>(true);

  // Active Crop / Preview Editor
  const [croppingId, setCroppingId] = useState<string | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropRectPct>({ xPct: 0, yPct: 0, wPct: 100, hPct: 100 });
  const [cropPreviewUrl, setCropPreviewUrl] = useState<string>('');
  const [cropPreviewBytes, setCropPreviewBytes] = useState<number>(0);

  const defaultVehicle = useMemo(
    () => vehicles.find((v) => v.id === defaultVehicleId) || vehicles[0],
    [vehicles, defaultVehicleId]
  );

  const croppingItem = useMemo(
    () => candidates.find((c) => c.id === croppingId) || null,
    [candidates, croppingId]
  );

  const handleBatchFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setParsing(true);
    onError('');
    try {
      const nextSummaries: ExtractedPdfSummary[] = [];
      const nextCandidates: CandidateBindingState[] = [];
      const nextFileMap: Record<string, File> = { ...rawPdfFiles };

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
          nextFileMap[f.name] = f;
          const summary = await extractSinglePdfWithoutAi(f, vehicles, {
            includePageSnapshots: includeSnapshots,
            onPageProgress: (page, total) => {
              setParseProgress(`正在本機解析第 ${i + 1}/${files.length} 份 PDF：${f.name}（第 ${page}/${total} 頁，0 AI 消耗）`);
            },
          });
          nextSummaries.push(summary);
          if (i === 0 && summary.matchedVehicleId) {
            setDefaultVehicleId(summary.matchedVehicleId);
          }
          for (const cand of summary.candidates) {
            nextCandidates.push({
              ...cand,
              selected: cand.kind === 'embedded' && cand.suggestedAngle !== 'unassigned',
              assignedAngle: cand.suggestedAngle,
              targetVehicleId: summary.matchedVehicleId,
              targetTrimName: '__default__',
            });
          }
        } else if (f.type.startsWith('image/')) {
          setParseProgress(`正在載入本機實車圖片 (${i + 1}/${files.length})：${f.name}`);
          const cand = await loadLocalPhotoAsCandidate(f);
          nextCandidates.push({
            ...cand,
            selected: true,
            assignedAngle: cand.suggestedAngle,
            targetVehicleId: defaultVehicleId,
            targetTrimName: defaultTrimName,
          });
        }
      }

      setRawPdfFiles(nextFileMap);
      setPdfSummaries((prev) => [...nextSummaries, ...prev]);
      setCandidates((prev) => [...nextCandidates, ...prev]);
      onNotify(
        `已完成 ${files.length} 份檔案本機解析（共擷取 ${nextCandidates.length} 張圖片候選，全程未使用 Gemini API）。`
      );
    } catch (err) {
      onError(err instanceof Error ? `PDF 解析失敗：${err.message}` : 'PDF 檔案解析失敗');
    } finally {
      setParsing(false);
      setParseProgress('');
    }
  };

  const updateCandidate = (id: string, patch: Partial<CandidateBindingState>) => {
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const applyDefaultVehicleToAll = () => {
    setCandidates((prev) =>
      prev.map((c) => ({
        ...c,
        targetVehicleId: defaultVehicleId,
        targetTrimName: defaultTrimName,
      }))
    );
    onNotify(`已將所有待處理圖片之目標車款切換為「TOYOTA ${defaultVehicle?.name || ''}」。`);
  };

  const openCropEditor = async (item: CandidateBindingState) => {
    setCroppingId(item.id);
    setDraftCrop(item.cropRect);
    try {
      const res = await cropAndCompressImage(item.dataUrl, item.cropRect, {
        maxWidth: maxOutputWidth,
        quality: jpegQuality,
        filename: item.sourceFileName,
      });
      setCropPreviewUrl(res.previewUrl);
      setCropPreviewBytes(res.byteSize);
    } catch {
      setCropPreviewUrl(item.croppedPreviewUrl || item.dataUrl);
      setCropPreviewBytes(item.byteSizeApprox);
    }
  };

  const refreshCropPreview = async (nextRect: CropRectPct) => {
    setDraftCrop(nextRect);
    if (!croppingItem) return;
    try {
      const res = await cropAndCompressImage(croppingItem.dataUrl, nextRect, {
        maxWidth: maxOutputWidth,
        quality: jpegQuality,
        filename: croppingItem.sourceFileName,
      });
      setCropPreviewUrl(res.previewUrl);
      setCropPreviewBytes(res.byteSize);
    } catch {
      // Ignore transient canvas calculation errors
    }
  };

  const applyCropPreset = (preset: 'full' | '16:9' | '4:3') => {
    let next: CropRectPct = { xPct: 0, yPct: 0, wPct: 100, hPct: 100 };
    if (preset === '16:9') {
      next = { xPct: 5, yPct: 16, wPct: 90, hPct: 68 };
    } else if (preset === '4:3') {
      next = { xPct: 8, yPct: 12, wPct: 84, hPct: 76 };
    }
    void refreshCropPreview(next);
  };

  const saveCropToCandidate = () => {
    if (!croppingItem) return;
    updateCandidate(croppingItem.id, {
      cropRect: draftCrop,
      croppedPreviewUrl: cropPreviewUrl,
      compressedBytes: cropPreviewBytes,
      selected: true,
    });
    setCroppingId(null);
    onNotify('已套用裁切與壓縮設定。');
  };

  const handleSavePdfTextDraft = async (summary: ExtractedPdfSummary) => {
    const targetV = vehicles.find((v) => v.id === summary.matchedVehicleId) || defaultVehicle;
    if (!targetV) return;
    try {
      await saveSyncDraft({
        id: `localpdf-${targetV.id}-${Date.now()}`,
        vehicleId: targetV.id,
        vehicleName: targetV.name,
        sourceType: 'official_pdf',
        status: 'pending_review',
        modelYear: summary.detectedModelYear,
        manufactureYear: '待原廠確認',
        generation: targetV.generation,
        startingPrice: 0,
        dimensions: summary.detectedDimensions,
        warranty: summary.detectedWarranty,
        safetySummary: targetV.trims[0]?.safetyFeatures || '待原廠確認',
        colors: [],
        trims: [],
        sourceLabel: `本機解析官方 PDF：${summary.fileName}`,
        sourceUrl: targetV.officialSourceUrl || 'https://www.toyota.com.tw/',
        groundingUrls: [],
        photoChecklist: [
          `已由 ${summary.fileName} 本機擷取 ${summary.candidates.length} 張候選畫面，請人工核對 5 視角綁定`,
        ],
        notes: `【零 AI 本機擷取偵測】等級關鍵字：${summary.detectedTrims.join('、') || '無'}。摘要節錄：${summary.rawTextExcerpt.slice(0, 500)}`,
        fetchedAt: todayStr(),
      });
      onNotify(`已將「${summary.fileName}」文字規格建檔至「待審核草稿佇列」（0 Gemini 消耗）。`);
    } catch (err) {
      onError(err instanceof Error ? err.message : '儲存文字草稿失敗');
    }
  };

  const handleCommitBatchUpload = async () => {
    const toUpload = candidates.filter((c) => c.selected && c.assignedAngle !== 'unassigned');
    if (toUpload.length === 0) {
      onError('請先勾選至少 1 張圖片，並為其指派明確的視角（車頭／車尾／側面／內裝／座艙）。');
      return;
    }

    setUploadingBatch(true);
    onError('');
    try {
      const today = todayStr();
      // Group uploaded asset metadata by targetVehicleId
      const perVehicleUpdates = new Map<
        string,
        Array<{
          angle: ImageAngle;
          trimName: string;
          fileUrl: string;
          sourceLabel: string;
        }>
      >();

      for (let i = 0; i < toUpload.length; i++) {
        const item = toUpload[i];
        const targetV = vehicles.find((v) => v.id === item.targetVehicleId) || defaultVehicle;
        if (!targetV) continue;

        setUploadProgress(`正在壓縮並上傳第 ${i + 1}/${toUpload.length} 張圖片 (${targetV.name} · ${item.assignedAngle})...`);

        const compressed = await cropAndCompressImage(item.dataUrl, item.cropRect, {
          maxWidth: maxOutputWidth,
          quality: jpegQuality,
          filename: `${targetV.id}_${item.assignedAngle}_p${item.pageNumber}`,
        });

        const uploaded = await uploadAdminFile(compressed.file, 'photo', false);
        const list = perVehicleUpdates.get(targetV.id) || [];
        list.push({
          angle: item.assignedAngle as ImageAngle,
          trimName: item.targetTrimName,
          fileUrl: uploaded.fileUrl,
          sourceLabel:
            item.kind === 'local_photo'
              ? `管理員實車上傳：${item.sourceFileName}`
              : `官方 PDF 電子型錄：${item.sourceFileName} (P.${item.pageNumber})`,
        });
        perVehicleUpdates.set(targetV.id, list);
      }

      // Apply angle bindings cleanly per affected vehicle & save to Firestore
      for (const [vehicleId, entries] of perVehicleUpdates.entries()) {
        const baseVehicle = vehicles.find((v) => v.id === vehicleId);
        if (!baseVehicle) continue;

        const cloned: Vehicle = JSON.parse(JSON.stringify(baseVehicle));
        const effectiveYear = customModelYear.trim() || cloned.modelYear;
        const effectiveGen = customGeneration.trim() || cloned.generation;

        if (!Array.isArray(cloned.angleImages) || cloned.angleImages.length < 5) {
          cloned.angleImages = createDefaultAngleImages({
            model: cloned.name,
            modelYear: effectiveYear,
            generation: effectiveGen,
            sourceUrl: cloned.officialSourceUrl,
          });
        }

        for (const entry of entries) {
          const angleLabel = ANGLE_META.find((m) => m.angle === entry.angle)?.label || '車頭外觀';
          const newAsset: VehicleImageAsset = {
            angle: entry.angle,
            label: angleLabel,
            url: entry.fileUrl,
            brand: 'TOYOTA',
            model: cloned.name,
            modelYear: effectiveYear,
            generation: effectiveGen,
            trimName: entry.trimName === '__default__' ? '台灣原廠標準外觀' : entry.trimName,
            sourceLabel: entry.sourceLabel,
            sourceUrl: cloned.officialSourceUrl || 'https://www.toyota.com.tw/',
            verified: true,
            uploadedAt: today,
          };

          if (entry.trimName === '__default__') {
            cloned.angleImages = cloned.angleImages.map((a) => (a.angle === entry.angle ? newAsset : a));
          } else {
            // Update matching trim's angleImages, and also populate main vehicle angle if empty
            cloned.trims = cloned.trims.map((tr) => {
              if (tr.name !== entry.trimName) return tr;
              const existingAngles =
                Array.isArray(tr.angleImages) && tr.angleImages.length > 0
                  ? [...tr.angleImages]
                  : createDefaultAngleImages({
                      model: cloned.name,
                      modelYear: effectiveYear,
                      generation: effectiveGen,
                      trimName: tr.name,
                      sourceUrl: cloned.officialSourceUrl,
                    });
              const updatedAngles = existingAngles.map((a) => (a.angle === entry.angle ? newAsset : a));
              return { ...tr, angleImages: updatedAngles };
            });

            const mainSlot = cloned.angleImages.find((a) => a.angle === entry.angle);
            if (!mainSlot || !mainSlot.verified || !mainSlot.url) {
              cloned.angleImages = cloned.angleImages.map((a) => (a.angle === entry.angle ? newAsset : a));
            }
          }
        }

        const verifiedFront = cloned.angleImages.find((a) => a.angle === 'front' && a.verified && a.url);
        const anyVerified = verifiedFront || cloned.angleImages.find((a) => a.verified && a.url);
        cloned.imageUrl = anyVerified ? anyVerified.url : cloned.imageUrl;
        cloned.hasCustomPhoto = Boolean(anyVerified);
        cloned.lastUpdatedAt = today;
        cloned.lastVerifiedAt = today;
        cloned.verificationStatus = 'verified';

        await saveVehicle(cloned);
      }

      // Optionally archive uploaded PDFs into catalogs (without calling Gemini!)
      if (alsoSaveRawPdfs && pdfSummaries.length > 0) {
        for (const summary of pdfSummaries) {
          const pdfFile = rawPdfFiles[summary.fileName];
          if (!pdfFile || pdfFile.size > 14.5 * 1024 * 1024) continue;
          const targetV = vehicles.find((v) => v.id === summary.matchedVehicleId) || defaultVehicle;
          if (!targetV) continue;
          setUploadProgress(`正在歸檔 PDF 型錄檔案：${summary.fileName}（0 AI 消耗）...`);
          const uploadedPdf = await uploadAdminFile(pdfFile, 'catalog', false, {
            vehicleId: targetV.id,
            vehicleName: targetV.name,
          });
          await saveCatalog({
            id: `cat-${targetV.id}-${Date.now()}`,
            title: `${targetV.name} 官方電子型錄 (${summary.fileName.replace(/\.pdf$/i, '')})`,
            vehicleId: targetV.id,
            vehicleName: targetV.name,
            modelYear: summary.detectedModelYear !== '待原廠確認' ? summary.detectedModelYear : targetV.modelYear,
            fileUrl: uploadedPdf.fileUrl,
            fileSizeLabel: uploadedPdf.fileSizeLabel,
            summaryText:
              summary.rawTextExcerpt.slice(0, 600) || `已透過本機零 AI 擷取歸檔 ${summary.pageCount} 頁型錄。`,
            verificationStatus: 'verified',
            isPublished: true,
          });
        }
      }

      // Uncheck uploaded items cleanly
      const uploadedIds = new Set(toUpload.map((u) => u.id));
      setCandidates((prev) => prev.filter((c) => !uploadedIds.has(c.id)));
      onNotify(`成功上傳並綁定 ${toUpload.length} 張實車照片至 ${perVehicleUpdates.size} 款車型資料庫！`);
    } catch (err) {
      onError(err instanceof Error ? err.message : '批次上傳綁定失敗');
    } finally {
      setUploadingBatch(false);
      setUploadProgress('');
    }
  };

  const visibleCandidates = useMemo(() => {
    if (filterKind === 'embedded') return candidates.filter((c) => c.kind !== 'page_snapshot');
    if (filterKind === 'unassigned') return candidates.filter((c) => c.assignedAngle === 'unassigned');
    return candidates;
  }, [candidates, filterKind]);

  const selectedCount = candidates.filter((c) => c.selected && c.assignedAngle !== 'unassigned').length;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header Guarantee Banner */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#EB0A1E]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>零 Gemini API 消耗 · iPhone / iPad 支援 · 禁止 AI 生成車輛圖</span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
            原廠 PDF 型錄與實車圖批次擷取／裁切／5 視角綁定工作台
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            直接在 iPhone、iPad 或電腦瀏覽器解析您擁有的多份 Toyota 原廠 PDF 型錄（不消耗 Gemini 額度），自動拆解車頭／車尾／側面／內裝／座艙圖片，支援互動裁切與壓縮後直接綁定台灣最新年式與等級（含 GR SPORT / ADVENTURE / Hybrid / PHEV）。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] text-white text-xs sm:text-sm font-semibold cursor-pointer inline-flex items-center gap-2 transition-colors">
            <FolderUp className="w-4 h-4 shrink-0" />
            <span>批次選擇多份 PDF</span>
            <input
              type="file"
              multiple
              accept="application/pdf"
              onChange={handleBatchFileSelect}
              className="hidden"
            />
          </label>
          <label className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold cursor-pointer inline-flex items-center gap-2 hover:opacity-90 transition-opacity">
            <Camera className="w-4 h-4 shrink-0" />
            <span>iPhone 相簿選圖</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleBatchFileSelect}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Extraction & Compression Options */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div className="space-y-1">
          <label className="text-[11px] text-zinc-500 block">預設綁定車款</label>
          <select
            value={defaultVehicleId}
            onChange={(e) => {
              setDefaultVehicleId(e.target.value);
              setDefaultTrimName('__default__');
            }}
            className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-medium"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                TOYOTA {v.name} ({v.modelYear})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-zinc-500 block">預設綁定等級外觀</label>
          <select
            value={defaultTrimName}
            onChange={(e) => setDefaultTrimName(e.target.value)}
            className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-medium"
          >
            <option value="__default__">全車系標準 5 視角主圖</option>
            {(defaultVehicle?.trims || []).map((t) => (
              <option key={t.name} value={t.name}>
                專屬等級：{t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-zinc-500 block">輸出壓縮品質與解析度</label>
          <select
            value={`${maxOutputWidth}:${jpegQuality}`}
            onChange={(e) => {
              const [w, q] = e.target.value.split(':');
              setMaxOutputWidth(Number(w) || 1600);
              setJpegQuality(Number(q) || 0.85);
            }}
            className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-mono-nums"
          >
            <option value="1600:0.85">高畫質 1600px · 85% JPEG</option>
            <option value="1280:0.80">行動輕量 1280px · 80% JPEG</option>
            <option value="1920:0.88">超清 1920px · 88% JPEG</option>
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeSnapshots}
              onChange={(e) => setIncludeSnapshots(e.target.checked)}
              className="accent-[#EB0A1E]"
            />
            <span>同時擷取整頁畫面供裁切</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={alsoSaveRawPdfs}
              onChange={(e) => setAlsoSaveRawPdfs(e.target.checked)}
              className="accent-[#EB0A1E]"
            />
            <span>上傳時一併歸檔 PDF 至型錄區</span>
          </label>
        </div>
      </div>

      {/* Override Year / Generation optional bar */}
      {candidates.length > 0 && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-3.5 flex flex-wrap items-center gap-3">
          <input
            placeholder="指定年式覆寫（選填，留空採車款現行年式）"
            value={customModelYear}
            onChange={(e) => setCustomModelYear(e.target.value)}
            className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
          />
          <input
            placeholder="指定世代標籤（選填）"
            value={customGeneration}
            onChange={(e) => setCustomGeneration(e.target.value)}
            className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
          />
          <button
            type="button"
            onClick={applyDefaultVehicleToAll}
            className="min-h-[38px] px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:border-[#EB0A1E]"
          >
            套用預設車款與等級至全部圖片
          </button>
        </div>
      )}

      {/* Parsing / Uploading live progress */}
      {(parsing || uploadingBatch) && (
        <div className="p-4 rounded-xl border border-[#EB0A1E]/40 bg-[#EB0A1E]/10 flex items-center gap-3 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100">
          <Loader2 className="w-4 h-4 animate-spin text-[#EB0A1E] shrink-0" />
          <span>{parseProgress || uploadProgress || '處理中...'}</span>
        </div>
      )}

      {/* Extracted PDF Deterministic Text Summaries */}
      {pdfSummaries.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            本機 PDF 文字與規格偵測結果（{pdfSummaries.length} 份）
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pdfSummaries.map((sum, idx) => (
              <div
                key={`${sum.fileName}-${idx}`}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#EB0A1E] shrink-0" />
                      <span>{sum.fileName}</span>
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono-nums">
                      {sum.pageCount} 頁 · {sum.fileSizeLabel} · 偵測車款：{sum.matchedVehicleName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSavePdfTextDraft(sum)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium hover:border-[#EB0A1E] shrink-0"
                  >
                    存文字草稿
                  </button>
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-400 grid grid-cols-2 gap-1.5">
                  <span>年式：{sum.detectedModelYear}</span>
                  <span>尺碼：{sum.detectedDimensions}</span>
                  <span className="col-span-2 truncate">
                    等級關鍵字：{sum.detectedTrims.join('、') || '標準車型'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Crop & Compression Modal Panel */}
      {croppingItem && (
        <div className="rounded-2xl border-2 border-[#EB0A1E] bg-zinc-50 dark:bg-[#0B0C0E] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Crop className="w-4 h-4 text-[#EB0A1E]" />
                <span>圖片裁切與壓縮微調（支援 iPhone / iPad 觸控滑桿）</span>
              </h4>
              <p className="text-[11px] text-zinc-500">
                來源：{croppingItem.sourceFileName} {croppingItem.pageNumber > 0 ? `P.${croppingItem.pageNumber}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCroppingId(null)}
              className="min-h-[36px] min-w-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 flex items-center justify-center"
              aria-label="關閉裁切"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Source + visual overlay */}
            <div className="lg:col-span-6 space-y-2">
              <p className="text-[11px] text-zinc-500">原圖裁切框範圍：</p>
              <div className="relative rounded-xl overflow-hidden bg-black border border-zinc-800">
                <img
                  src={croppingItem.dataUrl}
                  alt="原始待裁切圖"
                  className="w-full h-auto block select-none"
                />
                <div
                  className="absolute border-2 border-[#EB0A1E] bg-[#EB0A1E]/10 pointer-events-none"
                  style={{
                    left: `${draftCrop.xPct}%`,
                    top: `${draftCrop.yPct}%`,
                    width: `${draftCrop.wPct}%`,
                    height: `${draftCrop.hPct}%`,
                  }}
                />
              </div>
            </div>

            {/* Live compressed preview & touch sliders */}
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-500">裁切壓縮後預覽：</span>
                <span className="font-mono-nums font-semibold text-emerald-500">
                  約 {Math.max(1, Math.round(cropPreviewBytes / 1024))} KB (JPEG)
                </span>
              </div>
              <div className="aspect-video rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center">
                {cropPreviewUrl ? (
                  <img src={cropPreviewUrl} alt="裁切後預覽" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-xs text-zinc-500">計算預覽中...</span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyCropPreset('full')}
                  className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] hover:border-[#EB0A1E]"
                >
                  完整原圖 (100%)
                </button>
                <button
                  type="button"
                  onClick={() => applyCropPreset('16:9')}
                  className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] hover:border-[#EB0A1E]"
                >
                  去邊 16:9 寬景
                </button>
                <button
                  type="button"
                  onClick={() => applyCropPreset('4:3')}
                  className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] hover:border-[#EB0A1E]"
                >
                  車身置中 4:3
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <label className="space-y-1">
                  <span>左起點 ({draftCrop.xPct}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={draftCrop.xPct}
                    onChange={(e) => {
                      const x = Number(e.target.value);
                      void refreshCropPreview({
                        ...draftCrop,
                        xPct: x,
                        wPct: Math.min(draftCrop.wPct, 100 - x),
                      });
                    }}
                    className="w-full accent-[#EB0A1E]"
                  />
                </label>
                <label className="space-y-1">
                  <span>上起點 ({draftCrop.yPct}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={draftCrop.yPct}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      void refreshCropPreview({
                        ...draftCrop,
                        yPct: y,
                        hPct: Math.min(draftCrop.hPct, 100 - y),
                      });
                    }}
                    className="w-full accent-[#EB0A1E]"
                  />
                </label>
                <label className="space-y-1">
                  <span>寬度 ({draftCrop.wPct}%)</span>
                  <input
                    type="range"
                    min={15}
                    max={100 - draftCrop.xPct}
                    value={draftCrop.wPct}
                    onChange={(e) =>
                      void refreshCropPreview({ ...draftCrop, wPct: Number(e.target.value) })
                    }
                    className="w-full accent-[#EB0A1E]"
                  />
                </label>
                <label className="space-y-1">
                  <span>高度 ({draftCrop.hPct}%)</span>
                  <input
                    type="range"
                    min={15}
                    max={100 - draftCrop.yPct}
                    value={draftCrop.hPct}
                    onChange={(e) =>
                      void refreshCropPreview({ ...draftCrop, hPct: Number(e.target.value) })
                    }
                    className="w-full accent-[#EB0A1E]"
                  />
                </label>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={saveCropToCandidate}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EB0A1E] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>套用裁切並勾選上傳</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCroppingId(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Candidate Image Gallery & 5-Angle Binder */}
      {candidates.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 p-10 text-center space-y-2">
          <ImageIcon className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            尚未匯入 PDF 型錄或實車圖片
          </p>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            請點擊上方「批次選擇多份 PDF」或「iPhone 相簿選圖」，系統會於本機瀏覽器直接拆解圖檔（不需網路連線 Gemini AI），並讓您快速指定「車頭／車尾／側面／內裝／座艙」後批次綁定。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', label: `全部候選 (${candidates.length})` },
                  {
                    key: 'embedded',
                    label: `純內嵌圖／相簿 (${candidates.filter((c) => c.kind !== 'page_snapshot').length})`,
                  },
                  {
                    key: 'unassigned',
                    label: `待人工指定視角 (${candidates.filter((c) => c.assignedAngle === 'unassigned').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterKind(tab.key)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium border ${
                    filterKind === tab.key
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-transparent'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCandidates([])}
                className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs text-zinc-500 hover:text-[#EB0A1E]"
              >
                清空列表
              </button>
            </div>

            <button
              type="button"
              disabled={uploadingBatch || selectedCount === 0}
              onClick={handleCommitBatchUpload}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
            >
              {uploadingBatch ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>批次壓縮上傳並綁定 ({selectedCount} 張)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleCandidates.map((item) => {
              const itemVehicle = vehicles.find((v) => v.id === item.targetVehicleId) || defaultVehicle;
              const previewSrc = item.croppedPreviewUrl || item.dataUrl;
              const needsManualAngle = item.assignedAngle === 'unassigned';
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3.5 space-y-3 bg-zinc-50 dark:bg-[#0B0C0E] ${
                    item.selected
                      ? 'border-[#EB0A1E]/70'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {/* Thumbnail + check + delete */}
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-zinc-950 border border-zinc-800">
                    <img
                      src={previewSrc}
                      alt={item.sourceFileName}
                      className="w-full h-full object-contain"
                    />
                    <div className="absolute top-2 left-2 flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/80 text-white text-[11px] font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) => updateCandidate(item.id, { selected: e.target.checked })}
                          className="accent-[#EB0A1E]"
                        />
                        <span>選取</span>
                      </label>
                      <span className="px-2 py-1 rounded-md bg-black/75 text-zinc-200 text-[10px] font-mono-nums">
                        {item.kind === 'local_photo'
                          ? '實車照'
                          : item.kind === 'embedded'
                            ? `內嵌 P.${item.pageNumber}`
                            : `整頁 P.${item.pageNumber}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCandidates((prev) => prev.filter((c) => c.id !== item.id))}
                      className="absolute top-2 right-2 p-1.5 rounded-md bg-black/80 text-zinc-300 hover:text-[#EB0A1E]"
                      aria-label="移除候選圖片"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Auto-detection reason */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="truncate font-mono-nums">
                        {item.width}×{item.height} · 約 {Math.max(1, Math.round((item.compressedBytes || item.byteSizeApprox) / 1024))} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => openCropEditor(item)}
                        className="text-[#EB0A1E] font-semibold inline-flex items-center gap-1 hover:underline shrink-0"
                      >
                        <Crop className="w-3 h-3" />
                        <span>裁切／壓縮</span>
                      </button>
                    </div>
                    <p className={`text-[11px] flex items-start gap-1 leading-snug ${needsManualAngle ? 'text-amber-500' : 'text-zinc-500 dark:text-zinc-400'}`}>
                      {needsManualAngle && <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                      <span>{item.angleReason}</span>
                    </p>
                  </div>

                  {/* 5-Angle One-Tap Pills */}
                  <div className="grid grid-cols-5 gap-1">
                    {ANGLE_META.map((m) => {
                      const active = item.assignedAngle === m.angle;
                      return (
                        <button
                          key={m.angle}
                          type="button"
                          onClick={() =>
                            updateCandidate(item.id, {
                              assignedAngle: m.angle,
                              selected: true,
                            })
                          }
                          className={`min-h-[34px] px-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                              : 'bg-white dark:bg-[#141619] border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {m.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* Per-item vehicle & trim selector */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="綁定車款"
                      value={item.targetVehicleId}
                      onChange={(e) =>
                        updateCandidate(item.id, {
                          targetVehicleId: e.target.value,
                          targetTrimName: '__default__',
                        })
                      }
                      className="min-h-[34px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-[11px]"
                    >
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="綁定等級"
                      value={item.targetTrimName}
                      onChange={(e) =>
                        updateCandidate(item.id, { targetTrimName: e.target.value })
                      }
                      className="min-h-[34px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-[11px]"
                    >
                      <option value="__default__">標準 5 視角</option>
                      {(itemVehicle?.trims || []).map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
