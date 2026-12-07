import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = 'bluescat86@gmail.com';
const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_DAILY_QUOTA = Math.max(5, Math.min(5000, Number(process.env.GEMINI_DAILY_QUOTA || 80) || 80));

const BRAND_OFFICIAL_SITES: Record<string, string> = {
  Toyota: 'toyota.com.tw',
  Lexus: 'lexus.com.tw',
  Honda: 'honda-taiwan.com.tw',
  Mazda: 'mazda.com.tw',
  'Mercedes-Benz': 'mercedes-benz.com.tw',
  BMW: 'bmw.com.tw',
  Tesla: 'tesla.com/zh_tw',
  Volvo: 'volvocars.com/tw',
  Kia: 'kia.com.tw',
  Hyundai: 'hyundai-motor.com.tw',
  Nissan: 'nissan.com.tw',
  Subaru: 'subaru.asia/tw',
  Volkswagen: 'volkswagen.com.tw',
};

// Read Firebase project config safely
const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(configPath)
  ? (JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    })
  : {};

// Initialize Firebase Admin only for verifyIdToken (requires no IAM)
const adminApp = firebaseConfig.projectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId })
  : null;

// Server-side Gemini client
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('503');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

// Uploads directory with path confinement
const uploadsDir = path.resolve(process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'));
fs.mkdirSync(uploadsDir, { recursive: true });

// Runtime store outside uploads/ for AI response cache, daily quota, and usage logs
const runtimeDir = path.resolve(process.cwd(), '.runtime');
const runtimeStorePath = path.join(runtimeDir, 'ai-cache-and-logs.json');
try {
  fs.mkdirSync(runtimeDir, { recursive: true });
} catch {
  // Ignore if container filesystem is read-only; fallback to in-memory
}

interface CacheRecord {
  expiresAt: number;
  createdAt: number;
  payload: unknown;
}

interface ApiLogRecord {
  id: string;
  timestamp: string;
  endpoint: string;
  actionLabel: string;
  cacheHit: boolean;
  degraded: boolean;
  statusCode: number;
  latencyMs: number;
  detail: string;
}

interface RuntimeStore {
  dailyDate: string;
  dailyGeminiCalls: number;
  cacheHitsToday: number;
  errorCountToday: number;
  monthlyDate: string;
  monthlyGeminiCalls: number;
  monthlyCacheHits: number;
  monthlyErrorCount: number;
  aiManualPaused: boolean;
  monthlyAlertThreshold: number;
  logs: ApiLogRecord[];
  cache: Record<string, CacheRecord>;
}

function taipeiDateStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function loadRuntimeStore(): RuntimeStore {
  const today = taipeiDateStr();
  const thisMonth = today.slice(0, 7);
  try {
    if (fs.existsSync(runtimeStorePath)) {
      const parsed = JSON.parse(fs.readFileSync(runtimeStorePath, 'utf-8')) as Partial<RuntimeStore>;
      const sameDay = parsed.dailyDate === today;
      const sameMonth = parsed.monthlyDate === thisMonth;
      return {
        dailyDate: today,
        dailyGeminiCalls: sameDay ? Number(parsed.dailyGeminiCalls || 0) : 0,
        cacheHitsToday: sameDay ? Number(parsed.cacheHitsToday || 0) : 0,
        errorCountToday: sameDay ? Number(parsed.errorCountToday || 0) : 0,
        monthlyDate: thisMonth,
        monthlyGeminiCalls: sameMonth ? Number(parsed.monthlyGeminiCalls || 0) : 0,
        monthlyCacheHits: sameMonth ? Number(parsed.monthlyCacheHits || 0) : 0,
        monthlyErrorCount: sameMonth ? Number(parsed.monthlyErrorCount || 0) : 0,
        aiManualPaused: Boolean(parsed.aiManualPaused),
        monthlyAlertThreshold: Math.max(10, Math.min(50000, Number(parsed.monthlyAlertThreshold || 1500) || 1500)),
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 200) : [],
        cache: parsed.cache && typeof parsed.cache === 'object' ? parsed.cache : {},
      };
    }
  } catch {
    // Fallback cleanly
  }
  return {
    dailyDate: today,
    dailyGeminiCalls: 0,
    cacheHitsToday: 0,
    errorCountToday: 0,
    monthlyDate: thisMonth,
    monthlyGeminiCalls: 0,
    monthlyCacheHits: 0,
    monthlyErrorCount: 0,
    aiManualPaused: false,
    monthlyAlertThreshold: 1500,
    logs: [],
    cache: {},
  };
}

const runtimeStore: RuntimeStore = loadRuntimeStore();
let persistTimer: NodeJS.Timeout | null = null;
let lastAiControlSyncMs = 0;

function scheduleRuntimePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.writeFileSync(runtimeStorePath, JSON.stringify(runtimeStore), 'utf-8');
    } catch {
      // Ignore write failures in read-only environments
    }
  }, 400);
}

function ensureCurrentDayCounters() {
  const today = taipeiDateStr();
  const thisMonth = today.slice(0, 7);
  let changed = false;
  if (runtimeStore.dailyDate !== today) {
    runtimeStore.dailyDate = today;
    runtimeStore.dailyGeminiCalls = 0;
    runtimeStore.cacheHitsToday = 0;
    runtimeStore.errorCountToday = 0;
    changed = true;
  }
  if (runtimeStore.monthlyDate !== thisMonth) {
    runtimeStore.monthlyDate = thisMonth;
    runtimeStore.monthlyGeminiCalls = 0;
    runtimeStore.monthlyCacheHits = 0;
    runtimeStore.monthlyErrorCount = 0;
    changed = true;
  }
  if (changed) {
    scheduleRuntimePersist();
  }
}

async function syncAiControlFromFirestore(force = false): Promise<void> {
  if (!firebaseConfig.projectId || !firebaseConfig.apiKey) return;
  const now = Date.now();
  if (!force && now - lastAiControlSyncMs < 60_000) return;
  lastAiControlSyncMs = now;
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/ai_controls/global?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!resp.ok) return;
    const json = (await resp.json()) as {
      fields?: {
        aiManualPaused?: { booleanValue?: boolean };
        monthlyAlertThreshold?: { integerValue?: string; doubleValue?: number };
      };
    };
    const paused = json.fields?.aiManualPaused?.booleanValue;
    const thresholdRaw =
      json.fields?.monthlyAlertThreshold?.integerValue ?? json.fields?.monthlyAlertThreshold?.doubleValue;
    if (typeof paused === 'boolean') {
      runtimeStore.aiManualPaused = paused;
    }
    if (thresholdRaw !== undefined) {
      const parsedThreshold = Number(thresholdRaw);
      if (Number.isFinite(parsedThreshold) && parsedThreshold >= 10 && parsedThreshold <= 50000) {
        runtimeStore.monthlyAlertThreshold = Math.round(parsedThreshold);
      }
    }
    scheduleRuntimePersist();
  } catch {
    // Ignore transient network errors during background sync
  }
}

function recordApiLog(entry: Omit<ApiLogRecord, 'id' | 'timestamp'>) {
  ensureCurrentDayCounters();
  if (entry.cacheHit) {
    runtimeStore.cacheHitsToday += 1;
    runtimeStore.monthlyCacheHits += 1;
  }
  if (entry.statusCode >= 400 || entry.degraded) {
    runtimeStore.errorCountToday += 1;
    runtimeStore.monthlyErrorCount += 1;
  }
  runtimeStore.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (runtimeStore.logs.length > 200) {
    runtimeStore.logs.length = 200;
  }
  scheduleRuntimePersist();
}

function getCachedValue<T>(cacheKey: string): T | null {
  const rec = runtimeStore.cache[cacheKey];
  if (!rec) return null;
  if (Date.now() > rec.expiresAt) {
    delete runtimeStore.cache[cacheKey];
    scheduleRuntimePersist();
    return null;
  }
  return rec.payload as T;
}

function setCachedValue(cacheKey: string, payload: unknown, ttlMs: number) {
  const now = Date.now();
  runtimeStore.cache[cacheKey] = {
    createdAt: now,
    expiresAt: now + ttlMs,
    payload,
  };
  const keys = Object.keys(runtimeStore.cache);
  if (keys.length > 300) {
    keys.sort((a, b) => (runtimeStore.cache[a]?.createdAt || 0) - (runtimeStore.cache[b]?.createdAt || 0));
    for (const oldKey of keys.slice(0, keys.length - 250)) {
      delete runtimeStore.cache[oldKey];
    }
  }
  scheduleRuntimePersist();
}

function canInvokeLiveGemini(): { allowed: boolean; reason?: string } {
  ensureCurrentDayCounters();
  void syncAiControlFromFirestore();
  if (runtimeStore.aiManualPaused) {
    return {
      allowed: false,
      reason: '管理員已手動停止付費／即時 AI 呼叫（目前全面切換為 0 成本本地與 Firestore 已驗證資料庫模式）。',
    };
  }
  if (!process.env.GEMINI_API_KEY) {
    return { allowed: false, reason: '伺服器尚未設定 GEMINI_API_KEY' };
  }
  if (runtimeStore.dailyGeminiCalls >= GEMINI_DAILY_QUOTA) {
    return {
      allowed: false,
      reason: `已達今日 AI 即時搜尋安全額度上限 (${runtimeStore.dailyGeminiCalls}/${GEMINI_DAILY_QUOTA})，為避免額外費用已自動暫停即時 API 呼叫。`,
    };
  }
  return { allowed: true };
}

function incrementDailyGeminiCount() {
  ensureCurrentDayCounters();
  runtimeStore.dailyGeminiCalls += 1;
  runtimeStore.monthlyGeminiCalls += 1;
  scheduleRuntimePersist();
}

function isQuotaOrRateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
}

function buildLocalDatabaseConsultReply(
  queryText: string,
  knowledgeSnippets: Array<{ title?: string; category?: string; content?: string; sourceLabel?: string }>,
  catalogSummary: string,
  reason: string
): string {
  const tokens = queryText
    .toLowerCase()
    .split(/[\s,，。?？、/vs]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const catalogLines = catalogSummary
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const matchedVehicles = catalogLines.filter((line) => {
    const low = line.toLowerCase();
    return tokens.some((t) => low.includes(t));
  });

  const vehicleSection =
    matchedVehicles.length > 0
      ? matchedVehicles.slice(0, 6).join('\n')
      : catalogLines.slice(0, 4).join('\n') || '目前請直接於首頁車系總覽檢視 25 款完整規格。';

  const knowledgeSection =
    knowledgeSnippets.length > 0
      ? knowledgeSnippets
          .slice(0, 3)
          .map(
            (k) =>
              `- **${String(k.title || '知識庫條目')}**（來源：${String(k.sourceLabel || '展示中心資料庫')}）：${String(k.content || '').slice(0, 260)}${String(k.content || '').length > 260 ? '…' : ''}`
          )
          .join('\n')
      : '尚無相符之知識庫摘要。';

  return `> ⚠️ **即時搜尋暫時無法使用**：${reason}
> 以下僅呈現展示中心「已驗證本地／Firestore 資料庫」實際收錄之資料，**絕不編造即時網路結果或未確認報價**。

### 1. 展示中心已驗證車款紀錄
${vehicleSection}

### 2. 專屬汽車知識庫相符參考
${knowledgeSection}

### 3. 後續建議
- 若您要比較 **Toyota 同品牌車款**（如規格、價格、精裝版與貸款試算），可直接使用網站上方的「車款卡片」與「三車配備比較表」，全程**不依賴 AI 即時搜尋**即可精準比對。
- 若需當月最新和泰促銷配額或即時跨品牌報價確認，請直接透過 **LINE（ID：Niel666）** 或致電 **0902-055-722** 洽詢 **林湧勝顧問（北都敦化）**。`;
}

// In-memory sliding window rate limiter
interface RateEntry {
  timestamps: number[];
}
const rateStore = new Map<string, RateEntry>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateStore.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);
  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateStore.set(key, entry);
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  entry.timestamps.push(now);
  rateStore.set(key, entry);
  return { allowed: true, remaining: maxRequests - entry.timestamps.length, retryAfterSec: 0 };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return req.socket.remoteAddress || 'unknown';
}

interface AuthedRequest extends Request {
  userEmail?: string;
  userUid?: string;
}

async function optionalFirebaseAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ') && adminApp) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const decoded = await getAuth(adminApp).verifyIdToken(token);
        req.userUid = decoded.uid;
        req.userEmail = decoded.email;
      } catch {
        // Ignore invalid optional token for public routes; still rate-limited as guest
      }
    }
  }
  next();
}

async function requireAdminAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!adminApp) {
    res.status(500).json({ error: 'Firebase 專案尚未設定完成。' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: '需要管理員登入驗證（缺少授權憑證）。' });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.email_verified || decoded.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: '權限不足：僅限授權管理員存取此功能。' });
      return;
    }
    req.userUid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: '登入憑證無效或已過期，請重新登入管理員帳號。' });
  }
}

function handleGeminiHttpError(
  error: unknown,
  res: Response,
  fallbackMsg: string,
  extra?: { endpoint?: string; actionLabel?: string; startMs?: number; officialSiteUrl?: string }
) {
  console.error('Gemini API error:', error);
  const errMsg = error instanceof Error ? error.message : String(error);
  const latencyMs = extra?.startMs ? Date.now() - extra.startMs : 0;

  if (errMsg === 'GEMINI_API_KEY_MISSING') {
    if (extra?.endpoint) {
      recordApiLog({
        endpoint: extra.endpoint,
        actionLabel: extra.actionLabel || extra.endpoint,
        cacheHit: false,
        degraded: true,
        statusCode: 503,
        latencyMs,
        detail: 'GEMINI_API_KEY 未設定',
      });
    }
    res.status(503).json({
      error: '伺服器尚未設定 GEMINI_API_KEY，即時 Google Search 暫時無法使用（本系統已自動保留本地資料庫功能）。',
      degraded: true,
      officialSiteUrl: extra?.officialSiteUrl,
    });
    return;
  }
  if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED')) {
    if (extra?.endpoint) {
      recordApiLog({
        endpoint: extra.endpoint,
        actionLabel: extra.actionLabel || extra.endpoint,
        cacheHit: false,
        degraded: true,
        statusCode: 403,
        latencyMs,
        detail: 'API 金鑰權限錯誤',
      });
    }
    res.status(403).json({
      error: 'Gemini API 金鑰驗證失敗或權限不足，請確認伺服器 Settings > Secrets 設定。',
      degraded: true,
      officialSiteUrl: extra?.officialSiteUrl,
    });
    return;
  }
  if (isQuotaOrRateError(error)) {
    if (extra?.endpoint) {
      recordApiLog({
        endpoint: extra.endpoint,
        actionLabel: extra.actionLabel || extra.endpoint,
        cacheHit: false,
        degraded: true,
        statusCode: 429,
        latencyMs,
        detail: 'HTTP 429 RESOURCE_EXHAUSTED（免費配額暫時耗盡）',
      });
    }
    res.status(429).json({
      error: '即時搜尋暫時無法使用（Gemini API 免費配額或速率達上限 HTTP 429）。一般車型規配與 Toyota 車系比較可直接於網站本地資料庫查閱。',
      degraded: true,
      officialSiteUrl: extra?.officialSiteUrl,
    });
    return;
  }
  if (extra?.endpoint) {
    recordApiLog({
      endpoint: extra.endpoint,
      actionLabel: extra.actionLabel || extra.endpoint,
      cacheHit: false,
      degraded: false,
      statusCode: 500,
      latencyMs,
      detail: errMsg.slice(0, 140),
    });
  }
  res.status(500).json({
    error: fallbackMsg,
  });
}

function buildConsultantSystemInstruction(): string {
  return `你是「TOYOTA NIEL AI 智慧購車中心」的專屬 AI 購車顧問，協助北都汽車敦化營業所的專業銷售顧問「林湧勝（Niel Lin）」。
林湧勝顧問擁有 Mercedes-Benz 原廠技師、Audi 原廠技師、Lexus 服務接待及 Toyota 銷售顧問的完整跨品牌資歷。

【核心回答準則（務必嚴格遵守）】
1. **語言與在地化**：全程使用專業、親切、客觀的繁體中文（台灣汽車市場與法規用語，如：牌照稅、燃料費、規費、乙式/丙式車體險、和泰汽車、TSS 智動駕駛輔助系統）。
2. **台灣官網優先與年式區分**：
   - 請主動運用 Google Search 工具查詢台灣 Toyota 官方網站 (toyota.com.tw) 與各競品品牌台灣官網最新公告，嚴格禁止採用海外規格、右駕版本或過時世代數據替代台灣市場販售規格。
   - 若提及年份，務必清楚區分「年式 (Model Year)」與「出廠年份」。
   - 若下方【專屬知識庫與現場車款資料】中有提供管理員最新更新的資訊，優先納入參考並標明來源。
3. **嚴格區分資料性質（絕不捏造）**：
   - 明確區分「官方數據 / 原廠規格（台灣官網公告）」與「車主實測油耗 / 網路口碑評價（如 Mobile01、PTT Car、車評實測）」。
   - **絕對禁止捏造或猜測**未確認的售價、限時折扣優惠、現車庫存數量或精確交車等待天數。無法確認的項目必須標示「待原廠確認」或說明「實際優惠與配額需由林湧勝顧問依當月和泰專案即時查詢」。
4. **跨品牌客觀比較**：
   - 比較 Toyota 與 Lexus、Mazda、Honda、BMW、Mercedes-Benz、Tesla 等品牌時，秉持技師與服務接待出身的客觀專業角度：分析底盤調校、油電/純電架構、保養週期與長期妥善率、原廠保固、車身尺碼、二手殘值、主被動安全配備差異。
5. **結構化清晰呈現**：
   - 善用標題與項目符號，必要時附上對照表。
   - 若客戶需要精準報價、試乘安排或客製精裝影音菜單，引導聯繫林湧勝顧問（電話：0902-055-722、LINE ID：Niel666）。`;
}

function extractGroundingData(response: unknown) {
  const resObj = response as {
    candidates?: Array<{
      groundingMetadata?: {
        webSearchQueries?: string[];
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const metadata = resObj?.candidates?.[0]?.groundingMetadata;
  const rawChunks = metadata?.groundingChunks || [];
  const seen = new Set<string>();
  const sources: Array<{ title: string; url: string }> = [];
  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title || uri;
    if (uri && (uri.startsWith('https://') || uri.startsWith('http://')) && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: title || '參考來源', url: uri });
    }
  }
  const searchQueries = metadata?.webSearchQueries || [];
  return { sources, searchQueries };
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function safeJsonParse(rawText: string): Record<string, unknown> | null {
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function sanitizeTrimsArray(raw: unknown, fallbackPowertrain = '待原廠確認') {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      name: String(obj.name || '標準等級').slice(0, 80),
      powertrain: String(obj.powertrain || fallbackPowertrain).slice(0, 80),
      price: Math.max(0, Math.min(100000000, Number(obj.price) || 0)),
      engineSpec: String(obj.engineSpec || '待原廠確認').slice(0, 120),
      horsepower: String(obj.horsepower || '待原廠確認').slice(0, 80),
      fuelEconomy: String(obj.fuelEconomy || '待原廠確認').slice(0, 100),
      safetyFeatures: String(obj.safetyFeatures || '待原廠確認').slice(0, 160),
      highlights: String(obj.highlights || '待管理員核對').slice(0, 220),
    };
  });
}

// Server-side periodic check state (never auto-publishes; generates review alerts/status)
interface ServerSyncState {
  enabled: boolean;
  cadence: 'daily' | 'weekly' | 'manual_only';
  lastRunAt: string;
  lastRunStatus: string;
  checkedCount: number;
  lastCheckSummary: string;
  lastSources: Array<{ title: string; url: string }>;
}

const serverSyncState: ServerSyncState = {
  enabled: false,
  cadence: 'manual_only',
  lastRunAt: '',
  lastRunStatus: '尚未執行自動巡檢',
  checkedCount: 0,
  lastCheckSummary: '',
  lastSources: [],
};

async function runOfficialLineupAudit(targetModelName?: string) {
  const ai = getGeminiClient();
  const focusClause = targetModelName
    ? `重點查核台灣 Toyota「${targetModelName}」`
    : '全面巡檢台灣 Toyota 官方網站 (toyota.com.tw) 目前販售全車系（CROWN CROSSOVER/SPORT、RAV4/ADVENTURE/GR SPORT、URBAN CRUISER、bZ4X、LAND CRUISER、HILUX、YARIS CROSS、PRIUS PHEV、TOWN ACE 貨卡/廂型車、VIOS、ALTIS/GR SPORT、COROLLA CROSS/GR SPORT、COROLLA SPORT、CAMRY、GR86、GR YARIS、SIENNA、ALPHARD）';

  const prompt = `請透過 Google Search 查核 ${focusClause} 是否有最新年式、價格調整、新車上市或配備異動。
嚴格要求：
1. 只參考台灣官方來源（toyota.com.tw / hotaimotor.com.tw），不採海外資料。
2. 明確區分「年式」與「出廠年份」。
3. 無法確認的資訊請標記「待原廠確認」。
請用繁體中文條列今日 (${todayDateStr()}) 查核摘要（限 500 字內），供管理員人工覆核是否建立草稿更新。`;

  const resp = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    })
  );

  const { sources } = extractGroundingData(resp);
  const summary = (resp.text || '').trim().slice(0, 1500);
  serverSyncState.lastRunAt = new Date().toISOString();
  serverSyncState.checkedCount += 1;
  serverSyncState.lastRunStatus = `已完成官方巡檢 (${todayDateStr()})，結果已送入管理員待覆核摘要`;
  serverSyncState.lastCheckSummary = summary;
  serverSyncState.lastSources = sources.slice(0, 8);
  return { ...serverSyncState };
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower.endsWith('.local')) {
    return true;
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(lower)) {
    return true;
  }
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Baseline security headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Upload endpoint uses larger limit; standard API routes use 1MB
  app.use('/api/admin/upload', express.json({ limit: '22mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Sync persistent AI kill-switch in background so Cloud Run port binds immediately
  void syncAiControlFromFirestore(true);

  // Serve uploaded PDFs and photos safely (legacy /uploads)
  app.use('/uploads', express.static(uploadsDir, { dotfiles: 'deny' }));

  // Permanent Cloud Media Proxy: LRU memory -> local warm disk cache -> Firestore cloud_media REST API
  const mediaMemoryCache = new Map<string, { mimeType: string; buffer: Buffer }>();
  const setMediaMemoryCache = (id: string, mimeType: string, buffer: Buffer) => {
    if (buffer.length > 4 * 1024 * 1024) return;
    if (mediaMemoryCache.size >= 40) {
      const oldestKey = mediaMemoryCache.keys().next().value;
      if (oldestKey) mediaMemoryCache.delete(oldestKey);
    }
    mediaMemoryCache.set(id, { mimeType, buffer });
  };

  interface FirestoreMediaFields {
    mimeType?: { stringValue?: string };
    base64Data?: { stringValue?: string };
    chunkCount?: { integerValue?: string };
    isPublished?: { booleanValue?: boolean };
  }

  async function fetchCloudMediaDoc(docId: string): Promise<FirestoreMediaFields | null> {
    if (!firebaseConfig.projectId || !firebaseConfig.apiKey) return null;
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/cloud_media/${encodeURIComponent(docId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) return null;
      const json = (await resp.json()) as { fields?: FirestoreMediaFields };
      return json.fields || null;
    } finally {
      clearTimeout(timeout);
    }
  }

  app.get('/api/media/:id', async (req: Request, res: Response) => {
    const rawId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,128}$/.test(rawId)) {
      res.status(400).json({ error: '媒體代號格式不正確。' });
      return;
    }

    const memHit = mediaMemoryCache.get(rawId);
    if (memHit) {
      res.setHeader('Content-Type', memHit.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(memHit.buffer);
      return;
    }

    const binPath = path.resolve(uploadsDir, `${rawId}.bin`);
    const metaPath = path.resolve(uploadsDir, `${rawId}.meta.json`);
    if (binPath.startsWith(uploadsDir + path.sep) && fs.existsSync(binPath) && fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as { mimeType?: string };
        const buf = fs.readFileSync(binPath);
        const mimeType = meta.mimeType || 'application/octet-stream';
        setMediaMemoryCache(rawId, mimeType, buf);
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(buf);
        return;
      } catch {
        // Continue to Firestore REST recovery if local cache file was corrupted
      }
    }

    try {
      const fields = await fetchCloudMediaDoc(rawId);
      if (!fields || fields.isPublished?.booleanValue !== true) {
        res.status(404).json({ error: '找不到指定的雲端媒體檔案。' });
        return;
      }
      const mimeType = fields.mimeType?.stringValue || 'application/octet-stream';
      const chunkCount = Math.max(0, Math.min(45, Number(fields.chunkCount?.integerValue || 0) || 0));
      let fullBase64 = fields.base64Data?.stringValue || '';

      if (chunkCount > 0) {
        const chunkIndices = Array.from({ length: chunkCount }, (_, i) => i);
        const parts: string[] = [];
        for (let i = 0; i < chunkIndices.length; i += 5) {
          const batch = chunkIndices.slice(i, i + 5);
          const fetched = await Promise.all(
            batch.map((idx) => fetchCloudMediaDoc(`${rawId}_chunk_${idx}`))
          );
          for (const chunkFields of fetched) {
            if (!chunkFields?.base64Data?.stringValue) {
              res.status(404).json({ error: '雲端分段檔案尚未完整。' });
              return;
            }
            parts.push(chunkFields.base64Data.stringValue);
          }
        }
        fullBase64 = parts.join('');
      }

      if (!fullBase64) {
        res.status(404).json({ error: '雲端媒體內容空白。' });
        return;
      }

      const buf = Buffer.from(fullBase64, 'base64');
      try {
        if (binPath.startsWith(uploadsDir + path.sep)) {
          fs.writeFileSync(binPath, buf);
          fs.writeFileSync(metaPath, JSON.stringify({ mimeType, recoveredAt: new Date().toISOString() }), 'utf-8');
        }
      } catch {
        // Ignore read-only disk cache write errors
      }
      setMediaMemoryCache(rawId, mimeType, buf);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(buf);
    } catch (err) {
      console.error('Cloud media proxy error:', err);
      res.status(502).json({ error: '雲端媒體檔案暫時無法讀取，請稍後再試。' });
    }
  });

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    ensureCurrentDayCounters();
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      firebaseProject: firebaseConfig.projectId || null,
      model: GEMINI_MODEL,
      dailyQuotaLimit: GEMINI_DAILY_QUOTA,
      dailyGeminiCalls: runtimeStore.dailyGeminiCalls,
      monthlyGeminiCalls: runtimeStore.monthlyGeminiCalls,
      aiManualPaused: runtimeStore.aiManualPaused,
    });
  });

  // Sync status endpoint
  app.get('/api/sync/status', (_req: Request, res: Response) => {
    ensureCurrentDayCounters();
    res.json({
      ...serverSyncState,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      dailyQuotaLimit: GEMINI_DAILY_QUOTA,
      dailyGeminiCalls: runtimeStore.dailyGeminiCalls,
      aiManualPaused: runtimeStore.aiManualPaused,
    });
  });

  // Admin: API usage logs, daily & monthly quota, kill-switch, and cache telemetry
  app.get('/api/admin/api-logs', requireAdminAuth, async (_req: AuthedRequest, res: Response) => {
    ensureCurrentDayCounters();
    await syncAiControlFromFirestore();
    res.json({
      dailyDate: runtimeStore.dailyDate,
      dailyGeminiCalls: runtimeStore.dailyGeminiCalls,
      dailyQuotaLimit: GEMINI_DAILY_QUOTA,
      monthlyDate: runtimeStore.monthlyDate,
      monthlyGeminiCalls: runtimeStore.monthlyGeminiCalls,
      monthlyCacheHits: runtimeStore.monthlyCacheHits,
      monthlyErrorCount: runtimeStore.monthlyErrorCount,
      monthlyAlertThreshold: runtimeStore.monthlyAlertThreshold,
      aiManualPaused: runtimeStore.aiManualPaused,
      cacheEntries: Object.keys(runtimeStore.cache).length,
      cacheHitsToday: runtimeStore.cacheHitsToday,
      errorCountToday: runtimeStore.errorCountToday,
      logs: runtimeStore.logs,
    });
  });

  // Admin: Update manual paid/live AI pause switch & monthly alert threshold
  app.post('/api/admin/ai-control', requireAdminAuth, (req: AuthedRequest, res: Response) => {
    ensureCurrentDayCounters();
    const { aiManualPaused, monthlyAlertThreshold } = (req.body || {}) as {
      aiManualPaused?: unknown;
      monthlyAlertThreshold?: unknown;
    };
    if (typeof aiManualPaused !== 'boolean') {
      res.status(400).json({ error: '請提供布林值 aiManualPaused 參數。' });
      return;
    }
    const thresholdNum = Number(monthlyAlertThreshold ?? runtimeStore.monthlyAlertThreshold);
    if (!Number.isFinite(thresholdNum) || thresholdNum < 10 || thresholdNum > 50000) {
      res.status(400).json({ error: '每月警示門檻需介於 10 至 50,000 次之間。' });
      return;
    }

    runtimeStore.aiManualPaused = aiManualPaused;
    runtimeStore.monthlyAlertThreshold = Math.round(thresholdNum);
    scheduleRuntimePersist();

    recordApiLog({
      endpoint: '/api/admin/ai-control',
      actionLabel: aiManualPaused ? '手動停止付費／即時 AI 呼叫' : '恢復即時 AI 智慧搜尋',
      cacheHit: false,
      degraded: false,
      statusCode: 200,
      latencyMs: 1,
      detail: `開關狀態：${aiManualPaused ? '已暫停即時 AI' : '正常運作'}；月提醒門檻：${runtimeStore.monthlyAlertThreshold} 次`,
    });

    res.json({
      aiManualPaused: runtimeStore.aiManualPaused,
      monthlyAlertThreshold: runtimeStore.monthlyAlertThreshold,
      monthlyDate: runtimeStore.monthlyDate,
      monthlyGeminiCalls: runtimeStore.monthlyGeminiCalls,
    });
  });

  // Admin: clear AI response cache
  app.post('/api/admin/api-cache/clear', requireAdminAuth, (_req: AuthedRequest, res: Response) => {
    const prevCount = Object.keys(runtimeStore.cache).length;
    runtimeStore.cache = {};
    recordApiLog({
      endpoint: '/api/admin/api-cache/clear',
      actionLabel: '管理員清除回應快取',
      cacheHit: false,
      degraded: false,
      statusCode: 200,
      latencyMs: 1,
      detail: `已清除 ${prevCount} 筆快取紀錄`,
    });
    res.json({ cleared: prevCount });
  });

  // Admin: Production publish & hosting readiness probe (probing both AI Studio Shared URL & Firebase Hosting)
  app.get('/api/admin/deploy-status', requireAdminAuth, async (_req: AuthedRequest, res: Response) => {
    ensureCurrentDayCounters();
    const hostingUrl = 'https://toyota-niel-ai.web.app';
    const sharedAppUrl =
      process.env.SHARED_APP_URL ||
      'https://ais-pre-pptmxip2ncidehihdnaing-749546493549.asia-east1.run.app';
    const distBuilt = fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));

    const probeUrl = async (target: string, label: string) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        const probe = await fetch(target, { method: 'HEAD', signal: controller.signal });
        clearTimeout(timeout);
        return {
          status: probe.status,
          reachable: probe.ok,
          message: probe.ok
            ? `${label} 回應正常 (HTTP ${probe.status})`
            : `${label} 回應 HTTP ${probe.status}（尚未完成發布或需於雲端主控台重新部署）`,
        };
      } catch (err) {
        return {
          status: null,
          reachable: false,
          message: `無法連線至 ${target}：${err instanceof Error ? err.message.slice(0, 80) : '逾時'}`,
        };
      }
    };

    const [firebaseProbe, sharedProbe] = await Promise.all([
      probeUrl(hostingUrl, 'Firebase 網域'),
      probeUrl(sharedAppUrl, 'AI Studio 雲端公開網址'),
    ]);

    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      firebaseProject: firebaseConfig.projectId || null,
      hostingUrl,
      sharedAppUrl,
      appUrl: process.env.APP_URL || null,
      distBuilt,
      nodeVersion: process.version,
      keyIsolatedOnServer: true,
      rateLimiterActive: true,
      cloudMediaEnabled: Boolean(firebaseConfig.projectId && firebaseConfig.apiKey),
      dailyQuotaLimit: GEMINI_DAILY_QUOTA,
      aiManualPaused: runtimeStore.aiManualPaused,
      liveHostingStatus: firebaseProbe.status,
      liveHostingReachable: firebaseProbe.reachable,
      liveHostingMessage: firebaseProbe.message,
      sharedAppStatus: sharedProbe.status,
      sharedAppReachable: sharedProbe.reachable,
      sharedAppMessage: sharedProbe.message,
      checkedAt: new Date().toISOString(),
    });
  });

  // Admin: update periodic schedule config
  app.post('/api/sync/schedule', requireAdminAuth, (req: AuthedRequest, res: Response) => {
    const { enabled, cadence } = req.body as { enabled?: unknown; cadence?: unknown };
    if (typeof enabled !== 'boolean' || !['daily', 'weekly', 'manual_only'].includes(String(cadence))) {
      res.status(400).json({ error: '排程參數格式不正確。' });
      return;
    }
    serverSyncState.enabled = enabled;
    serverSyncState.cadence = cadence as 'daily' | 'weekly' | 'manual_only';
    serverSyncState.lastRunStatus = enabled
      ? `已啟用定期查核（週期：${cadence === 'daily' ? '每日' : cadence === 'weekly' ? '每週' : '僅手動'}；查核結果僅產生待審摘要，不自動發布）`
      : '已設定為僅手動立即查核';
    res.json(serverSyncState);
  });

  // Admin: run immediate periodic check audit across Taiwan official site
  app.post('/api/sync/run-audit', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    const startMs = Date.now();
    const rate = checkRateLimit(`sync:${req.userUid}`, 20, 60 * 60 * 1000);
    if (!rate.allowed) {
      recordApiLog({
        endpoint: '/api/sync/run-audit',
        actionLabel: '官方全車系巡檢',
        cacheHit: false,
        degraded: true,
        statusCode: 429,
        latencyMs: Date.now() - startMs,
        detail: '管理員頻率限制觸發',
      });
      res.status(429).json({ error: `查核請求過於頻繁，請於 ${rate.retryAfterSec} 秒後再試。` });
      return;
    }
    const quota = canInvokeLiveGemini();
    if (!quota.allowed) {
      recordApiLog({
        endpoint: '/api/sync/run-audit',
        actionLabel: '官方全車系巡檢',
        cacheHit: false,
        degraded: true,
        statusCode: 429,
        latencyMs: Date.now() - startMs,
        detail: quota.reason || '已達每日配額上限',
      });
      res.status(429).json({ error: quota.reason });
      return;
    }
    try {
      const { targetModelName } = (req.body || {}) as { targetModelName?: string };
      incrementDailyGeminiCount();
      const result = await runOfficialLineupAudit(
        typeof targetModelName === 'string' && targetModelName.trim() ? targetModelName.trim().slice(0, 80) : undefined
      );
      recordApiLog({
        endpoint: '/api/sync/run-audit',
        actionLabel: '官方全車系巡檢',
        cacheHit: false,
        degraded: false,
        statusCode: 200,
        latencyMs: Date.now() - startMs,
        detail: '完成台灣官網摘要查核',
      });
      res.json(result);
    } catch (error) {
      serverSyncState.lastRunAt = new Date().toISOString();
      serverSyncState.lastRunStatus = `查核未完成：${error instanceof Error ? error.message.slice(0, 120) : '連線異常'}`;
      handleGeminiHttpError(error, res, '官方網站定期巡檢執行失敗，請稍後再試。', {
        endpoint: '/api/sync/run-audit',
        actionLabel: '官方全車系巡檢',
        startMs,
      });
    }
  });

  // Admin: manual immediate single-vehicle official sync -> returns pending_review draft (NEVER auto-publishes)
  app.post('/api/ai/sync-vehicle', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    const startMs = Date.now();
    const rate = checkRateLimit(`sync:${req.userUid}`, 30, 60 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: `單車同步查核請求達上限，請於 ${rate.retryAfterSec} 秒後再試。` });
      return;
    }

    try {
      const { vehicleId, vehicleName, officialSourceUrl, skipCache } = req.body as {
        vehicleId?: unknown;
        vehicleName?: unknown;
        officialSourceUrl?: unknown;
        skipCache?: unknown;
      };

      if (typeof vehicleId !== 'string' || typeof vehicleName !== 'string' || !vehicleName.trim()) {
        res.status(400).json({ error: '請指定要即時查核的車款名稱。' });
        return;
      }

      const safeName = vehicleName.trim().slice(0, 80);
      const safeId = vehicleId.trim().slice(0, 120);
      const safeUrl = typeof officialSourceUrl === 'string' && officialSourceUrl.trim() ? officialSourceUrl.trim() : 'https://www.toyota.com.tw/';
      const cacheKey = `sync::${safeId.toLowerCase()}`;

      if (!skipCache) {
        const cached = getCachedValue<{ draft: Record<string, unknown>; sources: Array<{ title: string; url: string }> }>(cacheKey);
        if (cached) {
          recordApiLog({
            endpoint: '/api/ai/sync-vehicle',
            actionLabel: `官網查核：${safeName}`,
            cacheHit: true,
            degraded: false,
            statusCode: 200,
            latencyMs: Date.now() - startMs,
            detail: '命中 6 小時官網同步快取（0 API 消耗）',
          });
          res.json({ ...cached, cached: true });
          return;
        }
      }

      const quota = canInvokeLiveGemini();
      if (!quota.allowed) {
        recordApiLog({
          endpoint: '/api/ai/sync-vehicle',
          actionLabel: `官網查核：${safeName}`,
          cacheHit: false,
          degraded: true,
          statusCode: 429,
          latencyMs: Date.now() - startMs,
          detail: quota.reason || '已達每日額度上限',
        });
        res.status(429).json({ error: quota.reason, degraded: true, officialSiteUrl: safeUrl });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `請使用 Google Search 查核「台灣 Toyota 官方網站 (toyota.com.tw / hotaimotor.com.tw)」目前販售「TOYOTA ${safeName}」的最新官方規格。
參考官方連結：${safeUrl}

【嚴格規則】
1. 僅限台灣市場正式導入販售車型，禁止採用海外規配、左駕以外版本或舊世代資料。
2. 無法由台灣官方來源確認的欄位，務必填寫「待原廠確認」（數字價格若不確定請填 0）。
3. 必須分開回傳「modelYear (年式)」與「manufactureYear (出廠年份)」。
4. 必須回傳「dimensions (車身尺碼 長×寬×高／軸距)」與「warranty (原廠保固條件)」。

請只回傳單一 JSON 物件（可用 \`\`\`json 包裹），結構如下：
{
  "modelYear": "例：2026 年式（未確認請填 待原廠確認）",
  "manufactureYear": "例：2025 / 2026 出廠（未確認請填 待原廠確認）",
  "generation": "世代名稱（例：第 6 代）",
  "startingPrice": 0,
  "dimensions": "長 × 寬 × 高 mm｜軸距 mm（未確認請填 待原廠確認）",
  "warranty": "原廠新車與電池保固說明",
  "safetySummary": "TSS 與主要安全科技名稱",
  "colors": ["官方車色名稱陣列"],
  "officialSourceUrl": "確認之台灣 Toyota 官網 URL",
  "trims": [
    {
      "name": "等級名稱",
      "powertrain": "動力架構",
      "price": 0,
      "engineSpec": "引擎排氣量或電池容量",
      "horsepower": "最大馬力／綜效馬力",
      "fuelEconomy": "能源署油耗或電耗",
      "safetyFeatures": "該等級安全配備",
      "highlights": "該等級特點"
    }
  ],
  "notes": "本次查核重點差異與建議管理員人工覆核事項（200字內）"
}`;

      incrementDailyGeminiCount();
      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        })
      );

      const rawText = (response.text || '').trim();
      const parsed = safeJsonParse(rawText) || {};
      const { sources } = extractGroundingData(response);
      const today = todayDateStr();

      const draft = {
        id: `draft-${safeId}-${Date.now()}`,
        vehicleId: safeId,
        vehicleName: safeName,
        sourceType: 'gemini_search' as const,
        status: 'pending_review' as const,
        modelYear: String(parsed.modelYear || '待原廠確認').slice(0, 60),
        manufactureYear: String(parsed.manufactureYear || '待原廠確認').slice(0, 80),
        generation: String(parsed.generation || '待原廠確認').slice(0, 100),
        startingPrice: Math.max(0, Math.min(100000000, Number(parsed.startingPrice) || 0)),
        dimensions: String(parsed.dimensions || '待原廠確認').slice(0, 200),
        warranty: String(parsed.warranty || '待原廠確認').slice(0, 240),
        safetySummary: String(parsed.safetySummary || '待原廠確認').slice(0, 400),
        colors: Array.isArray(parsed.colors)
          ? parsed.colors.slice(0, 15).map((c) => String(c).slice(0, 40))
          : [],
        trims: sanitizeTrimsArray(parsed.trims),
        sourceLabel: '台灣 Toyota 官方網站 (Google Search 即時查核)',
        sourceUrl: String(parsed.officialSourceUrl || safeUrl).slice(0, 500),
        groundingUrls: sources.slice(0, 10).map((s) => s.url),
        photoChecklist: [
          '車頭外觀照（確認年式/GR SPORT/ADVENTURE 水箱罩與燈組）',
          '車尾外觀照（確認台灣車型銘牌與燈具）',
          '車側線條照（確認鋁圈造型與輪拱飾板）',
          '車室內裝照（確認台灣導入內裝配色與座椅）',
          '駕駛座艙照（左駕版台灣規格方向盤、螢幕與排檔介面）',
        ],
        notes: String(parsed.notes || rawText.slice(0, 600) || '已完成即時搜尋查核，請管理員逐欄確認後再發布。').slice(0, 1800),
        fetchedAt: today,
      };

      const payload = { draft, sources };
      setCachedValue(cacheKey, payload, 6 * 60 * 60 * 1000);
      recordApiLog({
        endpoint: '/api/ai/sync-vehicle',
        actionLabel: `官網查核：${safeName}`,
        cacheHit: false,
        degraded: false,
        statusCode: 200,
        latencyMs: Date.now() - startMs,
        detail: `成功取得 ${sources.length} 筆來源`,
      });
      res.json(payload);
    } catch (error) {
      handleGeminiHttpError(error, res, '單一車款官方資料即時查核失敗，請稍後再試。', {
        endpoint: '/api/ai/sync-vehicle',
        actionLabel: '單車官網查核',
        startMs,
        officialSiteUrl: 'https://www.toyota.com.tw/',
      });
    }
  });

  // Admin: verify an external image URL safely
  app.post('/api/admin/verify-image-url', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { url } = req.body as { url?: unknown };
      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ error: '請提供圖片網址。' });
        return;
      }
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url.trim());
      } catch {
        res.status(400).json({ error: '網址格式不正確。' });
        return;
      }
      if (!['https:', 'http:'].includes(parsedUrl.protocol) || isPrivateOrLocalHostname(parsedUrl.hostname)) {
        res.status(400).json({ error: '僅允許公開網際網路 HTTP/HTTPS 圖片網址。' });
        return;
      }

      const headResp = await fetch(parsedUrl.toString(), { method: 'HEAD', redirect: 'follow' });
      const contentType = headResp.headers.get('content-type') || '';
      if (!headResp.ok || !contentType.startsWith('image/')) {
        res.status(400).json({
          error: `無法確認該連結為有效圖片（狀態 ${headResp.status}，類型 ${contentType || '未知'}），建議直接上傳原廠實車圖片檔案。`,
        });
        return;
      }
      res.json({ ok: true, contentType });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? `圖片網址連線驗證失敗：${err.message}` : '圖片網址驗證失敗',
      });
    }
  });

  // Gemini AI Multi-turn Consultant with Google Search Grounding + Cache + Quota + Honest 429 Local Fallback
  app.post('/api/ai/consult', optionalFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const startMs = Date.now();
    const ip = getClientIp(req);
    const rateKey = req.userUid ? `ai:user:${req.userUid}` : `ai:ip:${ip}`;
    const limit = req.userUid ? 60 : 20;
    const rate = checkRateLimit(rateKey, limit, 10 * 60 * 1000);
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));

    const body = (req.body || {}) as {
      message?: unknown;
      history?: Array<{ role?: string; text?: string }>;
      knowledgeSnippets?: Array<{ title?: string; category?: string; content?: string; sourceLabel?: string }>;
      catalogSummary?: string;
    };

    const rawMsg = typeof body.message === 'string' ? body.message.trim() : '';
    const safeKnowledgeList = Array.isArray(body.knowledgeSnippets) ? body.knowledgeSnippets.slice(0, 6) : [];
    const safeCatalog = typeof body.catalogSummary === 'string' ? body.catalogSummary.slice(0, 4500) : '';

    if (!rawMsg || rawMsg.length > 2500) {
      res.status(400).json({ error: '請輸入 1 至 2,500 字以內的購車問題。' });
      return;
    }

    const safeHistory = Array.isArray(body.history)
      ? body.history
          .slice(-10)
          .filter(
            (item) =>
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0
          )
          .map((item) => ({
            role: item.role as 'user' | 'model',
            parts: [{ text: item.text!.slice(0, 4000) }],
          }))
      : [];

    const kbKey = safeKnowledgeList.map((k) => String(k.title || '')).join('|');
    const cacheKey = safeHistory.length === 0 ? `consult::${rawMsg.toLowerCase()}::${kbKey}` : '';

    // 1. Check duplicate question cache BEFORE rate/quota consumption
    if (cacheKey) {
      const cached = getCachedValue<{ reply: string; sources: Array<{ title: string; url: string }>; searchQueries: string[] }>(cacheKey);
      if (cached) {
        recordApiLog({
          endpoint: '/api/ai/consult',
          actionLabel: `顧問諮詢：${rawMsg.slice(0, 28)}`,
          cacheHit: true,
          degraded: false,
          statusCode: 200,
          latencyMs: Date.now() - startMs,
          detail: '命中重複問題快取（0 Gemini 呼叫）',
        });
        res.json({
          ...cached,
          model: GEMINI_MODEL,
          cached: true,
          degraded: false,
          rateRemaining: rate.remaining,
        });
        return;
      }
    }

    // 2. Per-IP/User rate limit -> honest local DB fallback
    if (!rate.allowed) {
      const reason = `短期詢問頻率已達上限（請於 ${rate.retryAfterSec} 秒後再試）`;
      recordApiLog({
        endpoint: '/api/ai/consult',
        actionLabel: `顧問諮詢：${rawMsg.slice(0, 28)}`,
        cacheHit: false,
        degraded: true,
        statusCode: 429,
        latencyMs: Date.now() - startMs,
        detail: reason,
      });
      res.json({
        reply: buildLocalDatabaseConsultReply(rawMsg, safeKnowledgeList, safeCatalog, reason),
        sources: [],
        searchQueries: [],
        model: 'local-verified-db',
        cached: false,
        degraded: true,
        degradedReason: reason,
        rateRemaining: 0,
      });
      return;
    }

    // 3. Daily quota check -> honest local DB fallback
    const quota = canInvokeLiveGemini();
    if (!quota.allowed) {
      const reason = quota.reason || '每日 AI 配額已達上限';
      recordApiLog({
        endpoint: '/api/ai/consult',
        actionLabel: `顧問諮詢：${rawMsg.slice(0, 28)}`,
        cacheHit: false,
        degraded: true,
        statusCode: 429,
        latencyMs: Date.now() - startMs,
        detail: reason,
      });
      res.json({
        reply: buildLocalDatabaseConsultReply(rawMsg, safeKnowledgeList, safeCatalog, reason),
        sources: [],
        searchQueries: [],
        model: 'local-verified-db',
        cached: false,
        degraded: true,
        degradedReason: reason,
        rateRemaining: rate.remaining,
      });
      return;
    }

    try {
      const safeKnowledge = safeKnowledgeList
        .map(
          (k, i) =>
            `[知識庫 #${i + 1}] ${String(k.title || '').slice(0, 120)} (${String(k.category || '').slice(0, 40)} / 來源：${String(k.sourceLabel || '內部資料庫').slice(0, 80)})\n${String(k.content || '').slice(0, 1500)}`
        )
        .join('\n\n');

      const fullPromptSuffix = [
        safeKnowledge ? `【顧問專屬知識庫檢索結果】\n${safeKnowledge}` : '',
        safeCatalog ? `【展示中心現行登錄車款摘要】\n${safeCatalog}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const ai = getGeminiClient();
      const contents = [
        ...safeHistory,
        {
          role: 'user' as const,
          parts: [
            {
              text: fullPromptSuffix
                ? `${rawMsg}\n\n---\n請參考以下系統檢索到的專屬資料並結合 Google Search 即時搜尋台灣原廠資訊回答：\n${fullPromptSuffix}`
                : rawMsg,
            },
          ],
        },
      ];

      incrementDailyGeminiCount();
      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents,
          config: {
            systemInstruction: buildConsultantSystemInstruction(),
            tools: [{ googleSearch: {} }],
          },
        })
      );

      const reply = response.text?.trim() || '抱歉，目前無法產生完整回覆，請稍後再試或直接透過 LINE 洽詢林湧勝顧問。';
      const { sources, searchQueries } = extractGroundingData(response);

      if (cacheKey && response.text?.trim()) {
        setCachedValue(cacheKey, { reply, sources, searchQueries }, 6 * 60 * 60 * 1000);
      }

      recordApiLog({
        endpoint: '/api/ai/consult',
        actionLabel: `顧問諮詢：${rawMsg.slice(0, 28)}`,
        cacheHit: false,
        degraded: false,
        statusCode: 200,
        latencyMs: Date.now() - startMs,
        detail: `Google Search 即時回答（${sources.length} 來源）`,
      });

      res.json({
        reply,
        sources,
        searchQueries,
        model: GEMINI_MODEL,
        cached: false,
        degraded: false,
        rateRemaining: rate.remaining,
      });
    } catch (error) {
      if (isQuotaOrRateError(error) || (error instanceof Error && error.message === 'GEMINI_API_KEY_MISSING')) {
        const reason = '遇到 HTTP 429（Gemini 免費層配額／速率上限），即時網路搜尋暫時無法使用';
        recordApiLog({
          endpoint: '/api/ai/consult',
          actionLabel: `顧問諮詢：${rawMsg.slice(0, 28)}`,
          cacheHit: false,
          degraded: true,
          statusCode: 429,
          latencyMs: Date.now() - startMs,
          detail: 'HTTP 429 自動切換本地已驗證資料庫',
        });
        res.json({
          reply: buildLocalDatabaseConsultReply(rawMsg, safeKnowledgeList, safeCatalog, reason),
          sources: [],
          searchQueries: [],
          model: 'local-verified-db',
          cached: false,
          degraded: true,
          degradedReason: reason,
          rateRemaining: rate.remaining,
        });
        return;
      }
      handleGeminiHttpError(error, res, 'AI 智慧顧問連線發生異常，請稍後再試。', {
        endpoint: '/api/ai/consult',
        actionLabel: `顧問諮詢：${rawMsg.slice(0, 28)}`,
        startMs,
      });
    }
  });

  // Cross-Brand Objective Comparison with Official Taiwan Brand Site Grounding + Cache
  app.post('/api/ai/cross-brand-compare', optionalFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const startMs = Date.now();
    const ip = getClientIp(req);
    const rateKey = req.userUid ? `ai:user:${req.userUid}` : `ai:ip:${ip}`;
    const limit = req.userUid ? 60 : 20;
    const rate = checkRateLimit(rateKey, limit, 10 * 60 * 1000);

    try {
      const { toyotaModel, competitorBrand, competitorModel, focus } = req.body as {
        toyotaModel?: unknown;
        competitorBrand?: unknown;
        competitorModel?: unknown;
        focus?: unknown;
      };

      if (
        typeof toyotaModel !== 'string' ||
        typeof competitorBrand !== 'string' ||
        typeof competitorModel !== 'string' ||
        !toyotaModel.trim() ||
        !competitorBrand.trim() ||
        !competitorModel.trim()
      ) {
        res.status(400).json({ error: '請指定要比較的 Toyota 車款與競品品牌及車型。' });
        return;
      }

      const safeToyota = toyotaModel.trim().slice(0, 80);
      const safeBrand = competitorBrand.trim().slice(0, 40);
      const safeComp = competitorModel.trim().slice(0, 80);
      const safeFocus = typeof focus === 'string' && focus.trim()
        ? focus.trim().slice(0, 200)
        : '台灣售價區間、年式與出廠年份差異、車身尺碼、動力與實測油耗/電耗、原廠保固與5年持有成本';
      const brandDomain = BRAND_OFFICIAL_SITES[safeBrand] || `${safeBrand} 台灣官方網站`;
      const officialSiteUrl = BRAND_OFFICIAL_SITES[safeBrand] ? `https://www.${BRAND_OFFICIAL_SITES[safeBrand]}` : undefined;

      const cacheKey = `compare::${safeToyota.toLowerCase()}::${safeBrand.toLowerCase()}::${safeComp.toLowerCase()}::${safeFocus.toLowerCase()}`;
      const cached = getCachedValue<{ analysis: string; sources: Array<{ title: string; url: string }>; searchQueries: string[] }>(cacheKey);
      if (cached) {
        recordApiLog({
          endpoint: '/api/ai/cross-brand-compare',
          actionLabel: `跨品牌：${safeToyota} vs ${safeBrand} ${safeComp}`,
          cacheHit: true,
          degraded: false,
          statusCode: 200,
          latencyMs: Date.now() - startMs,
          detail: '命中 12 小時跨品牌比較快取',
        });
        res.json({ ...cached, cached: true, rateRemaining: rate.remaining });
        return;
      }

      if (!rate.allowed) {
        res.status(429).json({
          error: `跨品牌分析請求次數已達短期上限，請於 ${rate.retryAfterSec} 秒後再試。`,
          degraded: true,
          officialSiteUrl,
        });
        return;
      }

      const quota = canInvokeLiveGemini();
      if (!quota.allowed) {
        recordApiLog({
          endpoint: '/api/ai/cross-brand-compare',
          actionLabel: `跨品牌：${safeToyota} vs ${safeBrand} ${safeComp}`,
          cacheHit: false,
          degraded: true,
          statusCode: 429,
          latencyMs: Date.now() - startMs,
          detail: quota.reason || '已達每日配額上限',
        });
        res.status(429).json({ error: quota.reason, degraded: true, officialSiteUrl });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `請針對台灣市場進行客觀深度的跨品牌購車比較：
- Toyota 車款：${safeToyota}（以台灣官網 toyota.com.tw 最新在售規格為主）
- 比較競品：${safeBrand} ${safeComp}（務必優先搜尋台灣官方網站 ${brandDomain} 最新規格，嚴禁採用過時或海外規格）
- 客戶最在意的重點：${safeFocus}

請使用 Google Search 查證台灣最新官方與車評資料，未查明之項目請標記「待原廠確認」，並嚴格分成以下段落回覆：
1. **官方最新年式、售價定位與車身尺碼對照**（標示兩品牌台灣官網來源）
2. **動力架構、原廠安全科技與台灣車主真實能耗／口碑**（區分官方測試值與實測口碑）
3. **原廠保固、跨品牌保養維修與長期持有成本分析**（結合技師與服務端實務觀點）
4. **適合哪一類買家？（客觀選購建議）**`;

      incrementDailyGeminiCount();
      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
          config: {
            systemInstruction: buildConsultantSystemInstruction(),
            tools: [{ googleSearch: {} }],
          },
        })
      );

      const { sources, searchQueries } = extractGroundingData(response);
      const payload = {
        analysis: response.text?.trim() || '暫時無法取得比較結果。',
        sources,
        searchQueries,
      };
      setCachedValue(cacheKey, payload, 12 * 60 * 60 * 1000);
      recordApiLog({
        endpoint: '/api/ai/cross-brand-compare',
        actionLabel: `跨品牌：${safeToyota} vs ${safeBrand} ${safeComp}`,
        cacheHit: false,
        degraded: false,
        statusCode: 200,
        latencyMs: Date.now() - startMs,
        detail: `完成跨品牌分析（${sources.length} 來源）`,
      });
      res.json({ ...payload, cached: false, rateRemaining: rate.remaining });
    } catch (error) {
      const brandStr = String((req.body as { competitorBrand?: unknown })?.competitorBrand || '');
      const officialSiteUrl = BRAND_OFFICIAL_SITES[brandStr] ? `https://www.${BRAND_OFFICIAL_SITES[brandStr]}` : undefined;
      handleGeminiHttpError(error, res, '跨品牌 AI 分析發生異常，請稍後再試。', {
        endpoint: '/api/ai/cross-brand-compare',
        actionLabel: '跨品牌客觀比較',
        startMs,
        officialSiteUrl,
      });
    }
  });

  // Grounded Cross-Brand Vehicle Spec Lookup (Official Taiwan Brand Site Priority + 24h Cache)
  app.post('/api/ai/vehicle-specs', optionalFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const startMs = Date.now();
    const ip = getClientIp(req);
    const rateKey = req.userUid ? `ai:user:${req.userUid}` : `ai:ip:${ip}`;
    const limit = req.userUid ? 60 : 20;
    const rate = checkRateLimit(rateKey, limit, 10 * 60 * 1000);

    try {
      const { brand, model } = req.body as { brand?: unknown; model?: unknown };
      if (typeof brand !== 'string' || typeof model !== 'string' || !brand.trim() || !model.trim()) {
        res.status(400).json({ error: '請選擇品牌並輸入欲比較的車型名稱。' });
        return;
      }

      const safeBrand = brand.trim().slice(0, 40);
      const safeModel = model.trim().slice(0, 80);
      const officialDomain = BRAND_OFFICIAL_SITES[safeBrand] || `${safeBrand} 台灣官方網站`;
      const officialSiteUrl = BRAND_OFFICIAL_SITES[safeBrand] ? `https://www.${BRAND_OFFICIAL_SITES[safeBrand]}` : undefined;

      const cacheKey = `specs::${safeBrand.toLowerCase()}::${safeModel.toLowerCase()}`;
      const cached = getCachedValue<{ spec: Record<string, unknown> }>(cacheKey);
      if (cached) {
        recordApiLog({
          endpoint: '/api/ai/vehicle-specs',
          actionLabel: `競品規格：${safeBrand} ${safeModel}`,
          cacheHit: true,
          degraded: false,
          statusCode: 200,
          latencyMs: Date.now() - startMs,
          detail: '命中 24 小時競品規格快取（0 API 消耗）',
        });
        res.json({ ...cached, cached: true });
        return;
      }

      if (!rate.allowed) {
        res.status(429).json({
          error: `規格查證請求次數已達短期上限，請於 ${rate.retryAfterSec} 秒後再試。`,
          degraded: true,
          officialSiteUrl,
        });
        return;
      }

      const quota = canInvokeLiveGemini();
      if (!quota.allowed) {
        recordApiLog({
          endpoint: '/api/ai/vehicle-specs',
          actionLabel: `競品規格：${safeBrand} ${safeModel}`,
          cacheHit: false,
          degraded: true,
          statusCode: 429,
          latencyMs: Date.now() - startMs,
          detail: quota.reason || '已達每日配額上限',
        });
        res.status(429).json({ error: quota.reason, degraded: true, officialSiteUrl });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `請使用 Google Search 優先從台灣官方網站（${officialDomain}）查證台灣市場目前正式販售的「${safeBrand} ${safeModel}」最新官方規格與建議售價。
【嚴格要求】
- 禁止使用海外未導入版本或過時舊世代數據。
- 無法確認的欄位請明確填寫「待原廠確認」，嚴禁猜測或捏造。
- 必須分開回傳「modelYear (年式)」與「manufactureYear (出廠年份)」。

請只回傳單一 JSON 物件（可用 \`\`\`json 包裹），欄位如下：
{
  "modelYear": "最新販售年式（例：2026 年式；未確認填 待原廠確認）",
  "manufactureYear": "出廠年份說明（未確認填 待原廠確認）",
  "trimName": "代表性販售等級名稱",
  "powertrain": "動力型式（例：油電 Hybrid / 渦輪汽油 / 純電 BEV）",
  "priceLabel": "台灣官方建議售價區間（例：NT$ 1,710,000 起）",
  "engineSpec": "引擎排氣量或電池架構",
  "horsepower": "最大馬力與扭力輸出",
  "fuelEconomy": "能源署測試油耗或電耗參考",
  "dimensions": "車身尺碼 長×寬×高 mm／軸距 mm",
  "warranty": "台灣原廠新車與動力/電池保固條件",
  "safetyFeatures": "主要主動安全輔助科技名稱",
  "colorsLabel": "主要車色簡介",
  "officialSourceUrl": "台灣官網參考頁面 URL",
  "highlights": "一句話定位與跨品牌比較重點"
}`;

      incrementDailyGeminiCount();
      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        })
      );

      const rawText = (response.text || '').trim();
      const parsed = safeJsonParse(rawText) || {};
      const { sources } = extractGroundingData(response);
      const today = todayDateStr();

      const specPayload = {
        spec: {
          id: `ext-${Date.now()}`,
          brand: safeBrand,
          model: safeModel,
          modelYear: String(parsed.modelYear || '待原廠確認').slice(0, 60),
          manufactureYear: String(parsed.manufactureYear || '待原廠確認').slice(0, 80),
          trimName: String(parsed.trimName || '台灣現行販售等級').slice(0, 80),
          powertrain: String(parsed.powertrain || '待原廠確認').slice(0, 80),
          priceLabel: String(parsed.priceLabel || '待原廠確認').slice(0, 100),
          engineSpec: String(parsed.engineSpec || '待原廠確認').slice(0, 120),
          horsepower: String(parsed.horsepower || '待原廠確認').slice(0, 80),
          fuelEconomy: String(parsed.fuelEconomy || '待原廠確認').slice(0, 100),
          dimensions: String(parsed.dimensions || '待原廠確認').slice(0, 160),
          warranty: String(parsed.warranty || '待原廠確認').slice(0, 180),
          safetyFeatures: String(parsed.safetyFeatures || '待原廠確認').slice(0, 140),
          colorsLabel: String(parsed.colorsLabel || '待原廠確認').slice(0, 100),
          highlights: String(parsed.highlights || rawText.slice(0, 180) || '已完成台灣官網查證').slice(0, 220),
          officialSourceUrl: String(parsed.officialSourceUrl || sources[0]?.url || officialSiteUrl || '').slice(0, 500),
          lastVerifiedAt: today,
          sources,
        },
      };

      setCachedValue(cacheKey, specPayload, 24 * 60 * 60 * 1000);
      recordApiLog({
        endpoint: '/api/ai/vehicle-specs',
        actionLabel: `競品規格：${safeBrand} ${safeModel}`,
        cacheHit: false,
        degraded: false,
        statusCode: 200,
        latencyMs: Date.now() - startMs,
        detail: `成功查證台灣官網（${sources.length} 來源）`,
      });
      res.json({ ...specPayload, cached: false });
    } catch (error) {
      const brandStr = String((req.body as { brand?: unknown })?.brand || '');
      const officialSiteUrl = BRAND_OFFICIAL_SITES[brandStr] ? `https://www.${BRAND_OFFICIAL_SITES[brandStr]}` : undefined;
      handleGeminiHttpError(error, res, '競品規格即時搜尋失敗，請稍後再試。', {
        endpoint: '/api/ai/vehicle-specs',
        actionLabel: '競品規格即時搜尋',
        startMs,
        officialSiteUrl,
      });
    }
  });

  // Protected Admin Upload Endpoint (5-angle Vehicle Photos, Portrait, & Official PDF Catalog Extraction)
  app.post('/api/admin/upload', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    const rate = checkRateLimit(`upload:${req.userUid}`, 60, 60 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: '上傳頻率過高，請稍後再試。' });
      return;
    }

    try {
      const { filename, mimeType, base64Data, kind, extractSummary, vehicleId, vehicleName, mediaId } = req.body as {
        filename?: unknown;
        mimeType?: unknown;
        base64Data?: unknown;
        kind?: unknown;
        extractSummary?: unknown;
        vehicleId?: unknown;
        vehicleName?: unknown;
        mediaId?: unknown;
      };

      if (typeof filename !== 'string' || typeof mimeType !== 'string' || typeof base64Data !== 'string') {
        res.status(400).json({ error: '上傳格式不正確。' });
        return;
      }

      const allowedImageMimes = ['image/jpeg', 'image/png', 'image/webp'];
      const isPdf = mimeType === 'application/pdf';
      const isImage = allowedImageMimes.includes(mimeType);

      if ((kind === 'catalog' && !isPdf) || ((kind === 'photo' || kind === 'portrait') && !isImage) || (!isPdf && !isImage)) {
        res.status(400).json({ error: '僅支援 JPG/PNG/WebP 照片或 PDF 電子型錄檔案。' });
        return;
      }

      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] || '' : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');
      const maxBytes = isPdf ? 15 * 1024 * 1024 : 8 * 1024 * 1024;
      if (buffer.length === 0 || buffer.length > maxBytes) {
        res.status(400).json({ error: isPdf ? 'PDF 型錄不可超過 15MB。' : '圖片檔案不可超過 8MB。' });
        return;
      }

      const ext = isPdf ? '.pdf' : mimeType === 'image/png' ? '.png' : mimeType === 'image/webp' ? '.webp' : '.jpg';
      const safeStem = path
        .basename(filename, path.extname(filename))
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 48) || 'asset';

      const validMediaId =
        typeof mediaId === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(mediaId.trim())
          ? mediaId.trim()
          : null;

      let fileUrl: string;
      if (validMediaId) {
        const binPath = path.resolve(uploadsDir, `${validMediaId}.bin`);
        const metaPath = path.resolve(uploadsDir, `${validMediaId}.meta.json`);
        if (!binPath.startsWith(uploadsDir + path.sep)) {
          res.status(400).json({ error: '媒體路徑驗證失敗。' });
          return;
        }
        fs.writeFileSync(binPath, buffer);
        fs.writeFileSync(metaPath, JSON.stringify({ mimeType, filename: safeStem, updatedAt: new Date().toISOString() }), 'utf-8');
        setMediaMemoryCache(validMediaId, mimeType, buffer);
        fileUrl = `/api/media/${validMediaId}`;
      } else {
        const uniqueName = `${safeStem}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const targetPath = path.resolve(uploadsDir, uniqueName);
        if (!targetPath.startsWith(uploadsDir + path.sep)) {
          res.status(400).json({ error: '檔案路徑驗證失敗。' });
          return;
        }
        fs.writeFileSync(targetPath, buffer);
        fileUrl = `/uploads/${uniqueName}`;
      }

      const fileSizeLabel =
        buffer.length >= 1024 * 1024
          ? `${(buffer.length / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(buffer.length / 1024))} KB`;

      let extractedSummary = '';
      let extractedDraft: Record<string, unknown> | null = null;
      let aiExtractionNote = '';

      if (isPdf && extractSummary === true) {
        const quota = canInvokeLiveGemini();
        if (!quota.allowed) {
          aiExtractionNote = `PDF 已儲存成功；因 ${quota.reason || 'Gemini API 配額或金鑰限制'}，略過 AI 摘要（建議改用零消耗的本機 PDF 批次解析）。`;
          recordApiLog({
            endpoint: '/api/admin/upload',
            actionLabel: `PDF 型錄 AI 解析：${safeStem}`,
            cacheHit: false,
            degraded: true,
            statusCode: 429,
            latencyMs: 0,
            detail: aiExtractionNote.slice(0, 120),
          });
        } else {
          const pdfStart = Date.now();
          try {
            incrementDailyGeminiCount();
            const ai = getGeminiClient();
            const pdfResp = await ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'application/pdf',
                      data: cleanBase64,
                    },
                  },
                  {
                    text: `請詳細閱讀這份 Toyota 官方 PDF 電子型錄（目標車款參考：${String(vehicleName || 'Toyota 車款').slice(0, 60)}），僅依據 PDF 內實際出現的文字與規格表擷取資訊，絕不可捏造型錄未出現的價格或數據（未出現者請填「待原廠確認」或 0）。
請回傳單一 JSON 物件（可用 \`\`\`json 包裹），欄位如下：
{
  "modelYear": "型錄標示之年式（未標註請填 待原廠確認）",
  "manufactureYear": "型錄標示之出廠年份（未標註請填 待原廠確認）",
  "generation": "世代或車型代號",
  "startingPrice": 0,
  "dimensions": "長×寬×高／軸距 mm",
  "warranty": "保固條款摘要",
  "safetySummary": "TSS 與安全配備摘要",
  "colors": ["型錄列出之車色清單"],
  "trims": [
    {
      "name": "等級名稱",
      "powertrain": "動力架構",
      "price": 0,
      "engineSpec": "引擎／電池規格",
      "horsepower": "馬力扭力",
      "fuelEconomy": "油耗／電耗",
      "safetyFeatures": "主要安全配備",
      "highlights": "該等級重點配備"
    }
  ],
  "photoChecklist": ["型錄中收錄的外觀／內裝／等級圖照核對清單（例：P.3 車頭照、P.8 座艙圖等）"],
  "summaryText": "繁體中文型錄完整重點摘要（限 700 字內）"
}`,
                  },
                ],
              },
            });

            const rawPdfText = (pdfResp.text || '').trim();
            const parsedPdf = safeJsonParse(rawPdfText);
            if (parsedPdf) {
              extractedSummary = String(parsedPdf.summaryText || rawPdfText).slice(0, 4000);
              const targetId = typeof vehicleId === 'string' && vehicleId.trim() ? vehicleId.trim().slice(0, 120) : 'all';
              const targetName = typeof vehicleName === 'string' && vehicleName.trim() ? vehicleName.trim().slice(0, 100) : 'Toyota 車款';
              extractedDraft = {
                id: `pdfdraft-${targetId}-${Date.now()}`,
                vehicleId: targetId,
                vehicleName: targetName,
                sourceType: 'official_pdf',
                status: 'pending_review',
                modelYear: String(parsedPdf.modelYear || '待原廠確認').slice(0, 60),
                manufactureYear: String(parsedPdf.manufactureYear || '待原廠確認').slice(0, 80),
                generation: String(parsedPdf.generation || '待原廠確認').slice(0, 100),
                startingPrice: Math.max(0, Math.min(100000000, Number(parsedPdf.startingPrice) || 0)),
                dimensions: String(parsedPdf.dimensions || '待原廠確認').slice(0, 200),
                warranty: String(parsedPdf.warranty || '待原廠確認').slice(0, 240),
                safetySummary: String(parsedPdf.safetySummary || '待原廠確認').slice(0, 400),
                colors: Array.isArray(parsedPdf.colors)
                  ? parsedPdf.colors.slice(0, 15).map((c) => String(c).slice(0, 40))
                  : [],
                trims: sanitizeTrimsArray(parsedPdf.trims),
                sourceLabel: `官方 PDF 電子型錄：${safeStem}`,
                sourceUrl: fileUrl,
                groundingUrls: [],
                photoChecklist: Array.isArray(parsedPdf.photoChecklist)
                  ? parsedPdf.photoChecklist.slice(0, 12).map((p) => String(p).slice(0, 150))
                  : ['請管理員比對 PDF 內外觀與座艙頁面後，於車輛編輯器上傳對應 5 視角官方圖片'],
                notes: '由官方 PDF 電子型錄自動擷取，尚未自動發布，請管理員核對無誤後再發布。',
                fetchedAt: todayDateStr(),
              };
            } else {
              extractedSummary = rawPdfText.slice(0, 4000);
            }
            recordApiLog({
              endpoint: '/api/admin/upload',
              actionLabel: `PDF AI 摘要：${safeStem}`,
              cacheHit: false,
              degraded: false,
              statusCode: 200,
              latencyMs: Date.now() - pdfStart,
              detail: 'PDF AI 擷取完成',
            });
          } catch (pdfErr) {
            const msg = pdfErr instanceof Error ? pdfErr.message : String(pdfErr);
            console.warn('PDF AI extraction skipped:', msg);
            aiExtractionNote = isQuotaOrRateError(pdfErr)
              ? 'PDF 已儲存成功；Gemini AI 解析因目前 API 配額上限略過，請改用「原廠 PDF 批次回匯（零 AI 消耗）」擷取圖片與文字。'
              : 'PDF 已儲存成功；AI 自動解析暫時無法使用，請手動確認規格內容。';
            recordApiLog({
              endpoint: '/api/admin/upload',
              actionLabel: `PDF AI 摘要：${safeStem}`,
              cacheHit: false,
              degraded: true,
              statusCode: isQuotaOrRateError(pdfErr) ? 429 : 500,
              latencyMs: Date.now() - pdfStart,
              detail: msg.slice(0, 120),
            });
          }
        }
      }

      res.json({
        fileUrl,
        fileSizeLabel,
        extractedSummary,
        extractedDraft,
        aiExtractionNote,
      });
    } catch (error) {
      console.error('Admin upload error:', error);
      res.status(500).json({ error: '檔案儲存失敗，請稍後再試。' });
    }
  });

  // Periodic background scheduler check (runs every 6 hours, checks daily/weekly cadence; NEVER auto-publishes)
  setInterval(async () => {
    if (!serverSyncState.enabled || serverSyncState.cadence === 'manual_only' || !process.env.GEMINI_API_KEY) {
      return;
    }
    const intervalMs = serverSyncState.cadence === 'daily' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
    const lastTs = serverSyncState.lastRunAt ? Date.parse(serverSyncState.lastRunAt) : 0;
    if (Date.now() - lastTs < intervalMs) {
      return;
    }
    try {
      await runOfficialLineupAudit();
    } catch (err) {
      serverSyncState.lastRunAt = new Date().toISOString();
      serverSyncState.lastRunStatus = `排程巡檢異常：${err instanceof Error ? err.message.slice(0, 100) : '失敗'}`;
    }
  }, 6 * 60 * 60 * 1000);

  // Explicit JSON 404 for unknown /api/* paths so SPA fallback never masks missing endpoints
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: '找不到指定的 API 路徑。' });
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.resolve(process.cwd(), 'dist');
    const metaDist = import.meta.dirname ? path.resolve(import.meta.dirname, 'dist') : cwdDist;
    const distDir = fs.existsSync(path.join(cwdDist, 'index.html')) ? cwdDist : metaDist;
    const distIndexPath = path.join(distDir, 'index.html');
    const rawHtml = fs.existsSync(distIndexPath) ? fs.readFileSync(distIndexPath, 'utf-8') : '';
    const defaultOgOrigin = 'https://ais-pre-pptmxip2ncidehihdnaing-749546493549.asia-east1.run.app';

    const serveSpaHtml = (req: Request, res: Response) => {
      if (!rawHtml) {
        res.status(404).send('Production build not found');
        return;
      }
      const forwardedProto = typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0]?.trim()
        : req.protocol;
      const host = req.get('host');
      const reqOrigin = host && !host.startsWith('127.0.0.1') && !host.startsWith('localhost')
        ? `${forwardedProto || 'https'}://${host}`
        : '';
      const resolvedOrigin = (process.env.APP_URL || reqOrigin || defaultOgOrigin).replace(/\/+$/, '');
      const html = rawHtml.split(defaultOgOrigin).join(resolvedOrigin);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(html);
    };

    app.use(express.static(distDir, { index: false }));
    app.get('/', serveSpaHtml);
    app.get('*', serveSpaHtml);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TOYOTA NIEL AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
