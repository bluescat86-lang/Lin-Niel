export type VehicleCategory = 'SUV' | 'Sedan' | 'MPV' | 'EV' | 'GR' | 'Commercial';

export type ImageAngle = 'front' | 'rear' | 'side' | 'interior' | 'cockpit';

export interface VehicleImageAsset {
  angle: ImageAngle;
  label: string; // 車頭 / 車尾 / 側面 / 內裝 / 座艙
  url: string;
  brand: string;
  model: string;
  modelYear: string;
  generation: string;
  trimName: string;
  sourceLabel: string;
  sourceUrl: string;
  verified: boolean;
  uploadedAt?: string;
}

export interface VehicleTrim {
  name: string;
  powertrain: string;
  price: number; // 0 = 待原廠確認／待顧問更新
  engineSpec: string;
  horsepower: string;
  fuelEconomy: string;
  safetyFeatures: string;
  highlights: string;
  angleImages?: VehicleImageAsset[];
}

export interface PackageTierInfo {
  title: string;
  priceDelta: number; // 0 = 原車 / 依車型專案報價
  items: string[];
}

export interface VehiclePackages {
  standard: PackageTierInfo;
  deluxe: PackageTierInfo;
  multimedia: PackageTierInfo;
}

export interface Vehicle {
  id: string;
  name: string;
  subtitle: string;
  category: VehicleCategory;
  powertrain: string;
  generation: string; // 車型世代（例：第 6 代 2026 年式）
  modelYear: string; // 年式（須與出廠年份分開標示）
  manufactureYear: string; // 出廠年份（須與年式分開標示）
  dimensions: string; // 車身尺碼（長×寬×高／軸距）
  warranty: string; // 原廠保固條件
  startingPrice: number;
  priceStatus: 'official' | 'pending_update';
  priceNote: string;
  inventoryStatus: '現車可交' | '接單引進' | '交期請洽顧問' | '暫停接單';
  promoNote: string;
  imageUrl: string; // 若 verified 圖片存在則對應代表圖，否則保持空字串並顯示原廠圖片待更新
  hasCustomPhoto: boolean;
  angleImages: VehicleImageAsset[]; // 5 視角專屬圖片綁定（車頭、車尾、側面、內裝、座艙）
  colors: string[];
  trims: VehicleTrim[];
  packages: VehiclePackages;
  ownerFeedbackSummary: string;
  officialSourceLabel: string;
  officialSourceUrl: string;
  verificationStatus: 'verified' | 'pending_review';
  lastUpdatedAt: string; // YYYY-MM-DD
  lastVerifiedAt: string; // YYYY-MM-DD
  isPublished: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface VehicleSyncDraft {
  id: string;
  vehicleId: string;
  vehicleName: string;
  sourceType: 'gemini_search' | 'official_pdf';
  status: 'pending_review' | 'approved' | 'discarded';
  modelYear: string;
  manufactureYear: string;
  generation: string;
  startingPrice: number;
  dimensions: string;
  warranty: string;
  safetySummary: string;
  colors: string[];
  trims: VehicleTrim[];
  sourceLabel: string;
  sourceUrl: string;
  groundingUrls: string[];
  photoChecklist: string[];
  notes: string;
  fetchedAt: string;
  updatedAt?: unknown;
}

export interface SyncScheduleConfig {
  id: string;
  enabled: boolean;
  cadence: 'daily' | 'weekly' | 'manual_only';
  lastRunAt: string;
  lastRunStatus: string;
  checkedCount: number;
  updatedAt?: unknown;
}

export interface Accessory {
  id: string;
  name: string;
  category: '安全科技' | '影音導航' | '外觀空力' | '內裝防護' | '充電與便利';
  price: number; // 0 = 依車型報價
  description: string;
  compatibleModels: string[];
  imageUrl: string;
  packageTier: '精裝版' | '影音精裝版' | '單選配件';
  isPublished: boolean;
  updatedAt?: unknown;
}

export interface CatalogDoc {
  id: string;
  title: string;
  vehicleId: string;
  vehicleName: string;
  modelYear: string;
  fileUrl: string;
  fileSizeLabel: string;
  summaryText: string;
  verificationStatus: 'verified' | 'pending_review';
  isPublished: boolean;
  updatedAt?: unknown;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: '台灣原廠規配' | '促銷與交期' | '跨品牌比較實務' | '保養與養車成本' | '型錄摘要';
  content: string;
  sourceLabel: string;
  sourceUrl: string;
  isPublished: boolean;
  updatedAt?: unknown;
}

export interface LeadSubmission {
  id: string;
  customerName: string;
  phone: string;
  lineId: string;
  inquiryType: '預約賞車試乘' | '精準報價詢價' | '貸款方案評估' | '配件選購諮詢';
  vehicleName: string;
  trimName: string;
  preferredDate: string;
  notes: string;
  status: 'new' | 'contacted' | 'completed';
  createdAt?: unknown;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
  searchQueries?: string[];
  knowledgeUsed?: string[];
  timestamp: string;
}

export interface CareerStep {
  role: string;
  period: string;
  summary: string;
}

export interface ConsultantProfile {
  id: string;
  advisorName: string;
  advisorEnglish: string;
  branch: string;
  phone: string;
  lineId: string;
  lineUrl: string;
  messengerUrl: string;
  portraitUrl: string;
  bioHeadline: string;
  bioSummary: string;
  careerHistory: CareerStep[];
  isPublished: boolean;
  updatedAt?: unknown;
}

export interface CrossBrandSpecItem {
  id: string;
  brand: string;
  model: string;
  modelYear: string;
  manufactureYear: string;
  trimName: string;
  powertrain: string;
  priceLabel: string;
  engineSpec: string;
  horsepower: string;
  fuelEconomy: string;
  dimensions: string;
  warranty: string;
  safetyFeatures: string;
  colorsLabel: string;
  highlights: string;
  officialSourceUrl: string;
  lastVerifiedAt: string;
  sources: GroundingSource[];
}

export interface ApiUsageLogEntry {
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

export interface ApiUsageReport {
  dailyDate: string;
  dailyGeminiCalls: number;
  dailyQuotaLimit: number;
  monthlyDate: string;
  monthlyGeminiCalls: number;
  monthlyCacheHits: number;
  monthlyErrorCount: number;
  monthlyAlertThreshold: number;
  aiManualPaused: boolean;
  cacheEntries: number;
  cacheHitsToday: number;
  errorCountToday: number;
  logs: ApiUsageLogEntry[];
}

export interface DeployStatusReport {
  geminiConfigured: boolean;
  firebaseProject: string | null;
  hostingUrl: string;
  sharedAppUrl: string | null;
  appUrl: string | null;
  distBuilt: boolean;
  nodeVersion: string;
  keyIsolatedOnServer: boolean;
  rateLimiterActive: boolean;
  cloudMediaEnabled: boolean;
  dailyQuotaLimit: number;
  aiManualPaused: boolean;
  liveHostingStatus: number | null;
  liveHostingReachable: boolean;
  liveHostingMessage: string;
  sharedAppStatus: number | null;
  sharedAppReachable: boolean;
  sharedAppMessage: string;
  checkedAt: string;
}

