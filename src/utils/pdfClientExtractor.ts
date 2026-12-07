import { getDocument, GlobalWorkerOptions, ImageKind, OPS } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ImageAngle, Vehicle } from '../types';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface CropRectPct {
  xPct: number; // 0..95
  yPct: number; // 0..95
  wPct: number; // 5..100
  hPct: number; // 5..100
}

export interface ExtractedPdfImageCandidate {
  id: string;
  sourceFileName: string;
  pageNumber: number;
  kind: 'embedded' | 'page_snapshot' | 'local_photo';
  dataUrl: string;
  width: number;
  height: number;
  byteSizeApprox: number;
  suggestedAngle: ImageAngle | 'unassigned';
  angleReason: string;
  suggestedTrimHint: string;
  cropRect: CropRectPct;
  croppedPreviewUrl?: string;
  compressedBytes?: number;
}

export interface ExtractedPdfSummary {
  fileName: string;
  fileSizeLabel: string;
  pageCount: number;
  matchedVehicleId: string;
  matchedVehicleName: string;
  detectedModelYear: string;
  detectedDimensions: string;
  detectedWarranty: string;
  detectedTrims: string[];
  rawTextExcerpt: string;
  candidates: ExtractedPdfImageCandidate[];
}

const KNOWN_VEHICLE_MATCHERS: Array<{ id: string; keywords: string[] }> = [
  { id: 'crown-sport', keywords: ['crown sport'] },
  { id: 'crown-crossover', keywords: ['crown crossover', 'crown 皇冠'] },
  { id: 'rav4-gr-sport', keywords: ['rav4 gr sport', 'rav4 gr-sport'] },
  { id: 'rav4-adventure', keywords: ['rav4 adventure'] },
  { id: 'rav4', keywords: ['rav4'] },
  { id: 'corolla-cross-gr-sport', keywords: ['corolla cross gr sport', 'corolla cross gr'] },
  { id: 'corolla-cross', keywords: ['corolla cross'] },
  { id: 'altis-gr-sport', keywords: ['altis gr sport', 'corolla altis gr'] },
  { id: 'altis', keywords: ['corolla altis', 'altis'] },
  { id: 'corolla-sport', keywords: ['corolla sport'] },
  { id: 'yaris-cross', keywords: ['yaris cross'] },
  { id: 'gr-yaris', keywords: ['gr yaris'] },
  { id: 'gr86', keywords: ['gr86', 'gr 86'] },
  { id: 'prius-phev', keywords: ['prius phev', 'prius'] },
  { id: 'town-ace-van', keywords: ['town ace 廂型', 'town ace van'] },
  { id: 'town-ace-pickup', keywords: ['town ace 貨卡', 'town ace'] },
  { id: 'urban-cruiser', keywords: ['urban cruiser'] },
  { id: 'land-cruiser', keywords: ['land cruiser'] },
  { id: 'bz4x', keywords: ['bz4x'] },
  { id: 'hilux', keywords: ['hilux'] },
  { id: 'camry', keywords: ['camry'] },
  { id: 'sienna', keywords: ['sienna'] },
  { id: 'alphard', keywords: ['alphard'] },
  { id: 'vios', keywords: ['vios'] },
];

const ANGLE_KEYWORDS: Array<{ angle: ImageAngle; label: string; words: string[] }> = [
  {
    angle: 'cockpit',
    label: '座艙',
    words: ['駕駛座艙', '數位儀表', '方向盤', '排檔', '抬頭顯示', '中控台', 'drive connect', 'hud', 'apple carplay'],
  },
  {
    angle: 'interior',
    label: '內裝',
    words: ['車室空間', '行李廂', '後座', '皮質座椅', '內裝', '雙區恆溫', '通風座椅', '全景天窗', '載貨空間'],
  },
  {
    angle: 'rear',
    label: '車尾',
    words: ['車尾', '尾燈', '後保桿', '後視', '尾門', '足踢感應', '貫穿式尾燈', '擴散器'],
  },
  {
    angle: 'side',
    label: '側面',
    words: ['車側', '軸距', '鋁圈', '輪圈', '輪拱', '車身線條', '車身長度', '離地高'],
  },
  {
    angle: 'front',
    label: '車頭',
    words: ['車頭', '水箱護罩', '頭燈', '日行燈', '前保桿', 'bi-beam', 'led 頭燈', '外觀設計'],
  },
];

function classifyAngleFromPageText(pageText: string): { angle: ImageAngle | 'unassigned'; reason: string } {
  const lower = pageText.toLowerCase();
  const scores: Array<{ angle: ImageAngle; label: string; hits: string[] }> = [];

  for (const rule of ANGLE_KEYWORDS) {
    const hits = rule.words.filter((w) => lower.includes(w));
    if (hits.length > 0) {
      scores.push({ angle: rule.angle, label: rule.label, hits });
    }
  }

  scores.sort((a, b) => b.hits.length - a.hits.length);
  if (scores.length === 0) {
    return { angle: 'unassigned', reason: '此頁文字未包含明確視角關鍵字，請手動選取視角' };
  }
  if (scores.length > 1 && scores[0].hits.length === scores[1].hits.length) {
    return {
      angle: 'unassigned',
      reason: `偵測到多重區塊（${scores[0].label} / ${scores[1].label}），請人工確認視角`,
    };
  }
  return {
    angle: scores[0].angle,
    reason: `依關鍵字自動判別「${scores[0].label}」(${scores[0].hits.slice(0, 2).join('、')})`,
  };
}

function detectTrimHint(text: string): string {
  const upper = text.toUpperCase();
  if (upper.includes('GR SPORT')) return 'GR SPORT 外觀';
  if (upper.includes('ADVENTURE')) return 'ADVENTURE 外觀';
  if (upper.includes('PHEV')) return 'PHEV 插電油電版';
  if (upper.includes('HYBRID') || text.includes('油電')) return 'Hybrid 油電版';
  return '台灣原廠標準外觀';
}

function matchVehicleFromText(
  fileName: string,
  fullText: string,
  vehicles: Vehicle[]
): { id: string; name: string } {
  const hay = `${fileName} ${fullText}`.toLowerCase();
  for (const matcher of KNOWN_VEHICLE_MATCHERS) {
    if (matcher.keywords.some((kw) => hay.includes(kw))) {
      const found = vehicles.find((v) => v.id === matcher.id);
      if (found) return { id: found.id, name: found.name };
    }
  }
  return { id: vehicles[0]?.id || 'rav4', name: vehicles[0]?.name || 'RAV4' };
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function drawPdfImageObjectToDataUrl(
  imgObj: unknown
): { dataUrl: string; width: number; height: number } | null {
  if (!imgObj || typeof imgObj !== 'object') return null;

  // Case 1: ImageBitmap or HTMLCanvasElement / HTMLImageElement
  if (typeof ImageBitmap !== 'undefined' && imgObj instanceof ImageBitmap) {
    if (imgObj.width < 180 || imgObj.height < 110) return null;
    const canvas = document.createElement('canvas');
    canvas.width = imgObj.width;
    canvas.height = imgObj.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(imgObj, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.88),
      width: imgObj.width,
      height: imgObj.height,
    };
  }

  const raw = imgObj as {
    bitmap?: ImageBitmap;
    width?: number;
    height?: number;
    data?: Uint8ClampedArray | Uint8Array;
    kind?: number;
  };

  if (raw.bitmap && raw.bitmap.width >= 180 && raw.bitmap.height >= 110) {
    const canvas = document.createElement('canvas');
    canvas.width = raw.bitmap.width;
    canvas.height = raw.bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(raw.bitmap, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.88),
      width: raw.bitmap.width,
      height: raw.bitmap.height,
    };
  }

  if (raw.data && raw.width && raw.height && raw.width >= 180 && raw.height >= 110) {
    const width = raw.width;
    const height = raw.height;
    const rgba = new Uint8ClampedArray(width * height * 4);
    const src = raw.data;

    if (raw.kind === ImageKind.RGBA_32BPP || src.length === width * height * 4) {
      rgba.set(src.subarray(0, rgba.length));
    } else if (raw.kind === ImageKind.RGB_24BPP || src.length === width * height * 3) {
      for (let i = 0, j = 0; i < width * height; i++, j += 3) {
        rgba[i * 4] = src[j];
        rgba[i * 4 + 1] = src[j + 1];
        rgba[i * 4 + 2] = src[j + 2];
        rgba[i * 4 + 3] = 255;
      }
    } else if (src.length === width * height) {
      for (let i = 0; i < width * height; i++) {
        const g = src[i];
        rgba[i * 4] = g;
        rgba[i * 4 + 1] = g;
        rgba[i * 4 + 2] = g;
        rgba[i * 4 + 3] = 255;
      }
    } else {
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imageData = new ImageData(rgba, width, height);
    ctx.putImageData(imageData, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.88),
      width,
      height,
    };
  }

  return null;
}

export async function extractSinglePdfWithoutAi(
  file: File,
  vehicles: Vehicle[],
  options: {
    maxPages?: number;
    includePageSnapshots?: boolean;
    onPageProgress?: (page: number, total: number) => void;
  } = {}
): Promise<ExtractedPdfSummary> {
  const maxPages = options.maxPages ?? 28;
  const includePageSnapshots = options.includePageSnapshots ?? true;
  const buffer = await file.arrayBuffer();
  const loadingTask = getDocument({ data: buffer });
  const pdf = await loadingTask.promise;

  const totalToProcess = Math.min(pdf.numPages, maxPages);
  const pageTexts: string[] = [];
  const candidates: ExtractedPdfImageCandidate[] = [];
  const seenSignatures = new Set<string>();

  for (let pageNum = 1; pageNum <= totalToProcess; pageNum++) {
    options.onPageProgress?.(pageNum, totalToProcess);
    const page = await pdf.getPage(pageNum);

    // 1. Extract plain text cleanly without Gemini
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((it) => ('str' in it ? it.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    pageTexts.push(`[P.${pageNum}] ${pageText}`);

    const { angle, reason } = classifyAngleFromPageText(pageText);
    const trimHint = detectTrimHint(pageText);

    // 2. Render page onto offscreen canvas to decode image XObjects & produce crisp fallback page preview
    const baseViewport = page.getViewport({ scale: 1 });
    const targetScale = Math.min(1.6, Math.max(0.85, 1100 / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale: targetScale });
    const renderCanvas = document.createElement('canvas');
    renderCanvas.width = Math.round(viewport.width);
    renderCanvas.height = Math.round(viewport.height);
    const renderCtx = renderCanvas.getContext('2d');

    if (renderCtx) {
      await page.render({ canvasContext: renderCtx, viewport, canvas: renderCanvas }).promise;
    }

    // 3. Extract embedded raster images directly from PDF operator list
    let pageEmbeddedCount = 0;
    try {
      const opList = await page.getOperatorList();
      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        if (fn !== OPS.paintImageXObject && fn !== OPS.paintImageMaskXObject) continue;
        const objName = opList.argsArray[i]?.[0];
        if (typeof objName !== 'string') continue;

        let imgObj: unknown = null;
        try {
          imgObj = page.objs.has(objName)
            ? page.objs.get(objName)
            : page.commonObjs.has(objName)
              ? page.commonObjs.get(objName)
              : null;
        } catch {
          imgObj = null;
        }

        const renderedImg = drawPdfImageObjectToDataUrl(imgObj);
        if (!renderedImg) continue;

        // Avoid tiny decorative strips or repeated logos
        const ratio = renderedImg.width / Math.max(1, renderedImg.height);
        if (ratio > 6 || ratio < 0.22) continue;

        const sig = `${renderedImg.width}x${renderedImg.height}:${renderedImg.dataUrl.slice(-48)}`;
        if (seenSignatures.has(sig)) continue;
        seenSignatures.add(sig);

        pageEmbeddedCount += 1;
        candidates.push({
          id: `pdf-img-${Date.now()}-${pageNum}-${pageEmbeddedCount}-${Math.random().toString(36).slice(2, 5)}`,
          sourceFileName: file.name,
          pageNumber: pageNum,
          kind: 'embedded',
          dataUrl: renderedImg.dataUrl,
          width: renderedImg.width,
          height: renderedImg.height,
          byteSizeApprox: Math.round((renderedImg.dataUrl.length * 3) / 4),
          suggestedAngle: angle,
          angleReason: reason,
          suggestedTrimHint: trimHint,
          cropRect: { xPct: 0, yPct: 0, wPct: 100, hPct: 100 },
        });
      }
    } catch {
      // Fall through cleanly to page snapshot below if operator list fails on complex PDFs
    }

    // 4. Add rendered page snapshot when requested or when page had no standalone raster image (composite vector brochure pages)
    if (renderCtx && (includePageSnapshots || pageEmbeddedCount === 0)) {
      const snapUrl = renderCanvas.toDataURL('image/jpeg', 0.84);
      candidates.push({
        id: `pdf-snap-${Date.now()}-${pageNum}-${Math.random().toString(36).slice(2, 5)}`,
        sourceFileName: file.name,
        pageNumber: pageNum,
        kind: 'page_snapshot',
        dataUrl: snapUrl,
        width: renderCanvas.width,
        height: renderCanvas.height,
        byteSizeApprox: Math.round((snapUrl.length * 3) / 4),
        suggestedAngle: angle,
        angleReason: `${reason}（整頁渲染截圖，可裁切去邊）`,
        suggestedTrimHint: trimHint,
        cropRect: { xPct: 5, yPct: 12, wPct: 90, hPct: 72 },
      });
    }

    page.cleanup();
  }

  const combinedText = pageTexts.join('\n');
  const matched = matchVehicleFromText(file.name, combinedText, vehicles);

  const yearMatch = combinedText.match(/\b(202[4-9])\s*年式/);
  const dimMatch = combinedText.match(/(4,\d{3}|5,\d{3}|3,\d{3})\s*[x×]\s*(1,\d{3}|2,\d{3})\s*[x×]\s*(1,\d{3}|2,\d{3})/);
  const detectedTrims: string[] = [];
  for (const kw of ['GR SPORT', 'ADVENTURE', 'Hybrid', 'PHEV', '旗艦', '尊爵', '豪華', '安心']) {
    if (combinedText.toUpperCase().includes(kw.toUpperCase())) {
      detectedTrims.push(kw);
    }
  }

  const warrantyMatch = combinedText.match(/新車[^。\n]{6,60}保固/);

  const pageCount = pdf.numPages;
  const destroyFn = (pdf as unknown as { destroy?: () => Promise<void> }).destroy;
  if (typeof destroyFn === 'function') {
    await destroyFn.call(pdf);
  } else if (typeof pdf.cleanup === 'function') {
    await pdf.cleanup();
  }

  return {
    fileName: file.name,
    fileSizeLabel: formatFileSize(file.size),
    pageCount,
    matchedVehicleId: matched.id,
    matchedVehicleName: matched.name,
    detectedModelYear: yearMatch ? `${yearMatch[1]} 年式` : '待原廠確認',
    detectedDimensions: dimMatch ? `${dimMatch[1]} × ${dimMatch[2]} × ${dimMatch[3]} mm` : '待原廠確認',
    detectedWarranty: warrantyMatch ? warrantyMatch[0].slice(0, 120) : '待原廠確認',
    detectedTrims,
    rawTextExcerpt: combinedText.slice(0, 6000),
    candidates,
  };
}

export async function loadLocalPhotoAsCandidate(file: File): Promise<ExtractedPdfImageCandidate> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('讀取照片失敗'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('圖片格式解析失敗'));
    img.src = dataUrl;
  });

  const lowerName = file.name.toLowerCase();
  let suggestedAngle: ImageAngle | 'unassigned' = 'unassigned';
  let angleReason = '手機 / 本機實車照片，請選擇綁定視角';
  if (lowerName.includes('front') || lowerName.includes('車頭')) {
    suggestedAngle = 'front';
    angleReason = '依檔名判別「車頭」';
  } else if (lowerName.includes('rear') || lowerName.includes('車尾')) {
    suggestedAngle = 'rear';
    angleReason = '依檔名判別「車尾」';
  } else if (lowerName.includes('side') || lowerName.includes('車側') || lowerName.includes('側面')) {
    suggestedAngle = 'side';
    angleReason = '依檔名判別「側面」';
  } else if (lowerName.includes('interior') || lowerName.includes('內裝')) {
    suggestedAngle = 'interior';
    angleReason = '依檔名判別「內裝」';
  } else if (lowerName.includes('cockpit') || lowerName.includes('座艙')) {
    suggestedAngle = 'cockpit';
    angleReason = '依檔名判別「座艙」';
  }

  return {
    id: `local-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceFileName: file.name,
    pageNumber: 0,
    kind: 'local_photo',
    dataUrl,
    width: dims.width,
    height: dims.height,
    byteSizeApprox: file.size,
    suggestedAngle,
    angleReason,
    suggestedTrimHint: detectTrimHint(file.name),
    cropRect: { xPct: 0, yPct: 0, wPct: 100, hPct: 100 },
  };
}

export async function cropAndCompressImage(
  sourceDataUrl: string,
  cropRect: CropRectPct,
  options: { maxWidth?: number; quality?: number; filename?: string } = {}
): Promise<{ file: File; previewUrl: string; width: number; height: number; byteSize: number }> {
  const maxWidth = options.maxWidth ?? 1600;
  const quality = options.quality ?? 0.85;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('圖片裁切載入失敗'));
    el.src = sourceDataUrl;
  });

  const sx = Math.max(0, Math.round((cropRect.xPct / 100) * img.naturalWidth));
  const sy = Math.max(0, Math.round((cropRect.yPct / 100) * img.naturalHeight));
  const sw = Math.max(20, Math.min(img.naturalWidth - sx, Math.round((cropRect.wPct / 100) * img.naturalWidth)));
  const sh = Math.max(20, Math.min(img.naturalHeight - sy, Math.round((cropRect.hPct / 100) * img.naturalHeight)));

  const scale = sw > maxWidth ? maxWidth / sw : 1;
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援 Canvas 裁切壓縮');

  ctx.fillStyle = '#0B0C0E';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('圖片壓縮編碼失敗'));
      },
      'image/jpeg',
      quality
    );
  });

  const previewUrl = canvas.toDataURL('image/jpeg', quality);
  const safeName = (options.filename || `toyota_official_${Date.now()}`).replace(/\.[^.]+$/, '') + '.jpg';
  const file = new File([blob], safeName, { type: 'image/jpeg' });

  return {
    file,
    previewUrl,
    width: outW,
    height: outH,
    byteSize: blob.size,
  };
}
