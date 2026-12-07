import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  BASELINE_DATE,
  INITIAL_ACCESSORIES,
  INITIAL_CATALOGS,
  INITIAL_CONSULTANT_PROFILE,
  INITIAL_KNOWLEDGE_DOCS,
  INITIAL_VEHICLES,
  OFFICIAL_SOURCE_LABEL,
} from '../data/toyotaLineup';
import { createDefaultAngleImages } from '../components/VehicleImageGuard';
import type {
  Accessory,
  ApiUsageReport,
  CatalogDoc,
  ConsultantProfile,
  DeployStatusReport,
  KnowledgeDoc,
  LeadSubmission,
  SyncScheduleConfig,
  Vehicle,
  VehicleImageAsset,
  VehicleSyncDraft,
  VehicleTrim,
} from '../types';

export interface BookingPrefill {
  vehicleName?: string;
  trimName?: string;
  inquiryType?: LeadSubmission['inquiryType'];
  notes?: string;
}

export interface AuditRunResult {
  enabled: boolean;
  cadence: SyncScheduleConfig['cadence'];
  lastRunAt: string;
  lastRunStatus: string;
  checkedCount: number;
  lastCheckSummary: string;
  lastSources: Array<{ title: string; url: string }>;
}

export interface UploadAdminResult {
  fileUrl: string;
  fileSizeLabel: string;
  extractedSummary: string;
  extractedDraft: VehicleSyncDraft | null;
  aiExtractionNote: string;
}

interface ShowroomContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  firestoreConnected: boolean;
  loginAdmin: () => Promise<void>;
  logoutAdmin: () => Promise<void>;
  vehicles: Vehicle[];
  accessories: Accessory[];
  catalogs: CatalogDoc[];
  knowledgeDocs: KnowledgeDoc[];
  consultantProfile: ConsultantProfile;
  leads: LeadSubmission[];
  syncDrafts: VehicleSyncDraft[];
  syncSchedule: SyncScheduleConfig;
  lastAuditSummary: string;
  lastAuditSources: Array<{ title: string; url: string }>;
  isUsingFirestoreVehicles: boolean;
  compareIds: string[];
  toggleCompareId: (id: string) => void;
  setCompareSlot: (slotIndex: number, vehicleId: string) => void;
  selectedAccessoryIds: string[];
  toggleAccessoryId: (id: string) => void;
  clearAccessories: () => void;
  activeVehicleModalId: string | null;
  setActiveVehicleModalId: (id: string | null) => void;
  financePresetPrice: number | null;
  setFinancePresetPrice: (price: number | null) => void;
  bookingPrefill: BookingPrefill | null;
  openBookingWithPrefill: (prefill: BookingPrefill) => void;
  saveVehicle: (v: Vehicle) => Promise<void>;
  deleteVehicle: (id: string) => Promise<void>;
  saveAccessory: (a: Accessory) => Promise<void>;
  deleteAccessory: (id: string) => Promise<void>;
  saveCatalog: (c: CatalogDoc) => Promise<void>;
  deleteCatalog: (id: string) => Promise<void>;
  saveKnowledgeDoc: (k: KnowledgeDoc) => Promise<void>;
  deleteKnowledgeDoc: (id: string) => Promise<void>;
  saveConsultantProfile: (p: ConsultantProfile) => Promise<void>;
  submitLead: (lead: Omit<LeadSubmission, 'id' | 'status' | 'createdAt'>) => Promise<string>;
  updateLeadStatus: (lead: LeadSubmission, status: LeadSubmission['status'], notes: string) => Promise<void>;
  seedBaselineToFirestore: () => Promise<void>;
  uploadAdminFile: (
    file: File,
    kind: 'photo' | 'catalog' | 'portrait',
    extractSummary?: boolean,
    meta?: { vehicleId?: string; vehicleName?: string }
  ) => Promise<UploadAdminResult>;
  triggerVehicleSync: (vehicle: Vehicle) => Promise<VehicleSyncDraft>;
  saveSyncDraft: (draft: VehicleSyncDraft) => Promise<void>;
  approveAndPublishDraft: (draft: VehicleSyncDraft) => Promise<void>;
  discardDraft: (draftId: string) => Promise<void>;
  updateSyncSchedule: (enabled: boolean, cadence: SyncScheduleConfig['cadence']) => Promise<void>;
  runScheduledAudit: (targetModelName?: string) => Promise<AuditRunResult>;
  verifyImageUrl: (url: string) => Promise<{ ok: boolean; contentType?: string }>;
  fetchApiLogs: () => Promise<ApiUsageReport>;
  clearApiCache: () => Promise<number>;
  fetchDeployStatus: () => Promise<DeployStatusReport>;
  updateAiControl: (aiManualPaused: boolean, monthlyAlertThreshold: number) => Promise<void>;
}

const ShowroomContext = createContext<ShowroomContextValue | null>(null);

const DEFAULT_SYNC_SCHEDULE: SyncScheduleConfig = {
  id: 'default_schedule',
  enabled: false,
  cadence: 'manual_only',
  lastRunAt: '',
  lastRunStatus: '尚未執行自動巡檢（僅手動或啟用定期查核後產生待審摘要，不會自動發布）',
  checkedCount: 0,
};

const LEGACY_AI_IMAGE_PATTERNS = [
  'suv_studio',
  'sedan_studio',
  'ev_mpv_studio',
  'hero_showroom',
];

function isLegacyAiImageUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return LEGACY_AI_IMAGE_PATTERNS.some((p) => lower.includes(p));
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 120);
  return cleaned || `item-${Date.now()}`;
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

async function prepareImagePayloadForCloud(
  rawDataUrl: string,
  rawMimeType: string
): Promise<{ dataUrl: string; mimeType: string }> {
  const cleanRaw = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] || '' : rawDataUrl;
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  const normalizedMime = allowedMimes.includes(rawMimeType) ? rawMimeType : 'image/jpeg';

  if (cleanRaw.length <= 520000) {
    return { dataUrl: rawDataUrl, mimeType: normalizedMime };
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
      const width = Math.max(1, Math.round((img.width || maxDim) * scale));
      const height = Math.max(1, Math.round((img.height || maxDim) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawDataUrl, mimeType: normalizedMime });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      let outUrl = canvas.toDataURL('image/jpeg', 0.85);
      for (const quality of [0.76, 0.66, 0.56, 0.45]) {
        const cleanOut = outUrl.split(',')[1] || '';
        if (cleanOut.length <= 520000) break;
        outUrl = canvas.toDataURL('image/jpeg', quality);
      }
      resolve({ dataUrl: outUrl, mimeType: 'image/jpeg' });
    };
    img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: normalizedMime });
    img.src = rawDataUrl;
  });
}

function sanitizeAngleAsset(asset: VehicleImageAsset, fallbackVehicle: {
  model: string;
  modelYear: string;
  generation: string;
  sourceUrl: string;
}): VehicleImageAsset {
  const cleanUrl = isLegacyAiImageUrl(asset.url) ? '' : String(asset.url || '').trim().slice(0, 1000);
  const verified = Boolean(asset.verified && cleanUrl);
  return {
    angle: asset.angle,
    label: String(asset.label || '').slice(0, 40),
    url: cleanUrl,
    brand: String(asset.brand || 'TOYOTA').slice(0, 40),
    model: String(asset.model || fallbackVehicle.model).slice(0, 100),
    modelYear: String(asset.modelYear || fallbackVehicle.modelYear).slice(0, 60),
    generation: String(asset.generation || fallbackVehicle.generation).slice(0, 100),
    trimName: String(asset.trimName || '台灣原廠標準外觀').slice(0, 100),
    sourceLabel: String(asset.sourceLabel || OFFICIAL_SOURCE_LABEL).slice(0, 160),
    sourceUrl: String(asset.sourceUrl || fallbackVehicle.sourceUrl || 'https://www.toyota.com.tw/').slice(0, 500),
    verified,
    uploadedAt: String(asset.uploadedAt || '').slice(0, 40),
  };
}

function sanitizeTrims(trims: VehicleTrim[], fallbackVehicle: {
  model: string;
  modelYear: string;
  generation: string;
  sourceUrl: string;
}): VehicleTrim[] {
  return (trims || []).slice(0, 12).map((t) => {
    const clean: VehicleTrim = {
      name: String(t.name || '標準等級').slice(0, 100),
      powertrain: String(t.powertrain || '待原廠確認').slice(0, 80),
      price: Math.max(0, Math.min(100000000, Number(t.price) || 0)),
      engineSpec: String(t.engineSpec || '待原廠確認').slice(0, 160),
      horsepower: String(t.horsepower || '待原廠確認').slice(0, 100),
      fuelEconomy: String(t.fuelEconomy || '待原廠確認').slice(0, 120),
      safetyFeatures: String(t.safetyFeatures || '待原廠確認').slice(0, 200),
      highlights: String(t.highlights || '').slice(0, 300),
    };
    if (Array.isArray(t.angleImages) && t.angleImages.length > 0) {
      clean.angleImages = t.angleImages.slice(0, 5).map((a) =>
        sanitizeAngleAsset(a, { ...fallbackVehicle, model: fallbackVehicle.model })
      );
    }
    return clean;
  });
}

function normalizeVehicle(raw: Partial<Vehicle>, baseline?: Vehicle): Vehicle {
  const id = sanitizeId(raw.id || baseline?.id || `model-${Date.now()}`);
  const name = String(raw.name || baseline?.name || 'TOYOTA 車款').slice(0, 100);
  const modelYear = String(raw.modelYear || baseline?.modelYear || '待原廠確認').slice(0, 60);
  const generation = String(raw.generation || baseline?.generation || '待原廠確認').slice(0, 100);
  const officialSourceUrl = String(
    raw.officialSourceUrl || baseline?.officialSourceUrl || 'https://www.toyota.com.tw/'
  ).slice(0, 500);

  const defaultAngles =
    baseline?.angleImages && baseline.angleImages.length > 0
      ? baseline.angleImages
      : createDefaultAngleImages({
          model: name,
          modelYear,
          generation,
          sourceUrl: officialSourceUrl,
        });

  const rawAngles = Array.isArray(raw.angleImages) && raw.angleImages.length > 0 ? raw.angleImages : defaultAngles;
  const angleImages = rawAngles.slice(0, 5).map((a) =>
    sanitizeAngleAsset(a, { model: name, modelYear, generation, sourceUrl: officialSourceUrl })
  );

  // Respect zero-AI-photo guardrail: strip legacy AI car studio URLs if unverified
  const rawImg = isLegacyAiImageUrl(raw.imageUrl || '') ? '' : String(raw.imageUrl || '').trim();
  const verifiedFront = angleImages.find((a) => a.angle === 'front' && a.verified && a.url);
  const anyVerified = verifiedFront || angleImages.find((a) => a.verified && a.url);
  const effectiveImageUrl = anyVerified ? anyVerified.url : raw.hasCustomPhoto && rawImg ? rawImg : '';
  const hasCustomPhoto = Boolean(effectiveImageUrl);

  return {
    id,
    name,
    subtitle: String(raw.subtitle ?? baseline?.subtitle ?? '').slice(0, 200),
    category: raw.category || baseline?.category || 'SUV',
    powertrain: String(raw.powertrain ?? baseline?.powertrain ?? '待原廠確認').slice(0, 80),
    generation,
    modelYear,
    manufactureYear: String(raw.manufactureYear || baseline?.manufactureYear || '待原廠確認').slice(0, 80),
    dimensions: String(raw.dimensions || baseline?.dimensions || '待原廠確認').slice(0, 200),
    warranty: String(raw.warranty || baseline?.warranty || '待原廠確認').slice(0, 240),
    startingPrice: Math.max(0, Math.min(100000000, Number(raw.startingPrice ?? baseline?.startingPrice ?? 0) || 0)),
    priceStatus: raw.priceStatus || baseline?.priceStatus || 'pending_update',
    priceNote: String(raw.priceNote ?? baseline?.priceNote ?? '依台灣 Toyota 官網最新公告為準').slice(0, 300),
    inventoryStatus: raw.inventoryStatus || baseline?.inventoryStatus || '交期請洽顧問',
    promoNote: String(raw.promoNote ?? baseline?.promoNote ?? '').slice(0, 500),
    imageUrl: effectiveImageUrl,
    hasCustomPhoto,
    angleImages,
    colors:
      Array.isArray(raw.colors) && raw.colors.length > 0
        ? raw.colors.slice(0, 20).map((c) => String(c).slice(0, 40))
        : baseline?.colors || ['待原廠確認'],
    trims: sanitizeTrims(
      Array.isArray(raw.trims) && raw.trims.length > 0 ? raw.trims : baseline?.trims || [],
      { model: name, modelYear, generation, sourceUrl: officialSourceUrl }
    ),
    packages: raw.packages || baseline?.packages || {
      standard: { title: '原車標配', priceDelta: 0, items: ['原廠標準配備'] },
      deluxe: { title: '精裝版', priceDelta: 0, items: ['依北都專案配置'] },
      multimedia: { title: '影音精裝版', priceDelta: 0, items: ['依北都專案配置'] },
    },
    ownerFeedbackSummary: String(raw.ownerFeedbackSummary ?? baseline?.ownerFeedbackSummary ?? '').slice(0, 2000),
    officialSourceLabel: String(raw.officialSourceLabel || baseline?.officialSourceLabel || OFFICIAL_SOURCE_LABEL).slice(
      0,
      160
    ),
    officialSourceUrl,
    verificationStatus: raw.verificationStatus || baseline?.verificationStatus || 'verified',
    lastUpdatedAt: String(raw.lastUpdatedAt || baseline?.lastUpdatedAt || BASELINE_DATE).slice(0, 40),
    lastVerifiedAt: String(raw.lastVerifiedAt || baseline?.lastVerifiedAt || BASELINE_DATE).slice(0, 40),
    isPublished: raw.isPublished ?? baseline?.isPublished ?? true,
    sortOrder: Math.max(0, Math.min(10000, Math.trunc(Number(raw.sortOrder ?? baseline?.sortOrder ?? 99) || 0))),
  };
}

function buildVehicleFirestorePayload(v: Vehicle) {
  const normalized = normalizeVehicle(v);
  return {
    id: normalized.id,
    name: normalized.name,
    subtitle: normalized.subtitle,
    category: normalized.category,
    powertrain: normalized.powertrain,
    generation: normalized.generation,
    modelYear: normalized.modelYear,
    manufactureYear: normalized.manufactureYear,
    dimensions: normalized.dimensions,
    warranty: normalized.warranty,
    startingPrice: normalized.startingPrice,
    priceStatus: normalized.priceStatus,
    priceNote: normalized.priceNote,
    inventoryStatus: normalized.inventoryStatus,
    promoNote: normalized.promoNote,
    imageUrl: normalized.imageUrl,
    hasCustomPhoto: normalized.hasCustomPhoto,
    angleImages: normalized.angleImages,
    colors: normalized.colors,
    trims: normalized.trims,
    packages: normalized.packages,
    ownerFeedbackSummary: normalized.ownerFeedbackSummary,
    officialSourceLabel: normalized.officialSourceLabel,
    officialSourceUrl: normalized.officialSourceUrl,
    verificationStatus: normalized.verificationStatus,
    lastUpdatedAt: normalized.lastUpdatedAt,
    lastVerifiedAt: normalized.lastVerifiedAt,
    isPublished: normalized.isPublished,
    sortOrder: normalized.sortOrder,
    updatedAt: serverTimestamp(),
  };
}

function buildSyncDraftPayload(draft: VehicleSyncDraft) {
  const id = sanitizeId(draft.id);
  return {
    id,
    vehicleId: String(draft.vehicleId || 'all').slice(0, 128),
    vehicleName: String(draft.vehicleName || 'Toyota 車款').slice(0, 100),
    sourceType: draft.sourceType === 'official_pdf' ? 'official_pdf' : 'gemini_search',
    status: draft.status || 'pending_review',
    modelYear: String(draft.modelYear || '待原廠確認').slice(0, 60),
    manufactureYear: String(draft.manufactureYear || '待原廠確認').slice(0, 80),
    generation: String(draft.generation || '待原廠確認').slice(0, 100),
    startingPrice: Math.max(0, Math.min(100000000, Number(draft.startingPrice) || 0)),
    dimensions: String(draft.dimensions || '待原廠確認').slice(0, 200),
    warranty: String(draft.warranty || '待原廠確認').slice(0, 240),
    safetySummary: String(draft.safetySummary || '待原廠確認').slice(0, 400),
    colors: (draft.colors || []).slice(0, 20).map((c) => String(c).slice(0, 40)),
    trims: sanitizeTrims(draft.trims || [], {
      model: draft.vehicleName || 'Toyota',
      modelYear: draft.modelYear || '待原廠確認',
      generation: draft.generation || '待原廠確認',
      sourceUrl: draft.sourceUrl || 'https://www.toyota.com.tw/',
    }),
    sourceLabel: String(draft.sourceLabel || OFFICIAL_SOURCE_LABEL).slice(0, 160),
    sourceUrl: String(draft.sourceUrl || 'https://www.toyota.com.tw/').slice(0, 500),
    groundingUrls: (draft.groundingUrls || []).slice(0, 15).map((u) => String(u).slice(0, 500)),
    photoChecklist: (draft.photoChecklist || []).slice(0, 15).map((p) => String(p).slice(0, 200)),
    notes: String(draft.notes || '').slice(0, 2000),
    fetchedAt: String(draft.fetchedAt || todayDateStr()).slice(0, 40),
    updatedAt: serverTimestamp(),
  };
}

export const ShowroomProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem('niel-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState(false);

  const [fsVehicles, setFsVehicles] = useState<Vehicle[]>([]);
  const [fsAccessories, setFsAccessories] = useState<Accessory[]>([]);
  const [fsCatalogs, setFsCatalogs] = useState<CatalogDoc[]>([]);
  const [fsKnowledge, setFsKnowledge] = useState<KnowledgeDoc[]>([]);
  const [fsProfile, setFsProfile] = useState<ConsultantProfile | null>(null);
  const [leads, setLeads] = useState<LeadSubmission[]>([]);
  const [syncDrafts, setSyncDrafts] = useState<VehicleSyncDraft[]>([]);
  const [syncSchedule, setSyncSchedule] = useState<SyncScheduleConfig>(DEFAULT_SYNC_SCHEDULE);
  const [lastAuditSummary, setLastAuditSummary] = useState('');
  const [lastAuditSources, setLastAuditSources] = useState<Array<{ title: string; url: string }>>([]);

  const [compareIds, setCompareIds] = useState<string[]>(['corolla-cross', 'rav4', 'camry']);
  const [selectedAccessoryIds, setSelectedAccessoryIds] = useState<string[]>([]);
  const [activeVehicleModalId, setActiveVehicleModalId] = useState<string | null>(null);
  const [financePresetPrice, setFinancePresetPrice] = useState<number | null>(null);
  const [bookingPrefill, setBookingPrefill] = useState<BookingPrefill | null>(null);

  const isAdmin = Boolean(user && user.emailVerified && user.email === ADMIN_EMAIL);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('niel-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    testFirestoreConnection().then(setFirestoreConnected);
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Sync server scheduler status
  useEffect(() => {
    fetch('/api/sync/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AuditRunResult | null) => {
        if (!data) return;
        setSyncSchedule((prev) => ({
          ...prev,
          enabled: Boolean(data.enabled),
          cadence: data.cadence || prev.cadence,
          lastRunAt: data.lastRunAt || prev.lastRunAt,
          lastRunStatus: data.lastRunStatus || prev.lastRunStatus,
          checkedCount: typeof data.checkedCount === 'number' ? data.checkedCount : prev.checkedCount,
        }));
        if (data.lastCheckSummary) setLastAuditSummary(data.lastCheckSummary);
        if (Array.isArray(data.lastSources)) setLastAuditSources(data.lastSources);
      })
      .catch(() => {
        // Ignore network error when offline
      });
  }, []);

  // Firestore listeners for catalog & showroom entities
  useEffect(() => {
    if (!authReady) return;

    const vehiclesQuery = isAdmin
      ? query(collection(db, 'vehicles'))
      : query(collection(db, 'vehicles'), where('isPublished', '==', true));

    const unsubVehicles = onSnapshot(
      vehiclesQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Vehicle);
        list.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
        setFsVehicles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'vehicles')
    );

    const accQuery = isAdmin
      ? query(collection(db, 'accessories'))
      : query(collection(db, 'accessories'), where('isPublished', '==', true));

    const unsubAcc = onSnapshot(
      accQuery,
      (snap) => setFsAccessories(snap.docs.map((d) => d.data() as Accessory)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'accessories')
    );

    const catQuery = isAdmin
      ? query(collection(db, 'catalogs'))
      : query(collection(db, 'catalogs'), where('isPublished', '==', true));

    const unsubCat = onSnapshot(
      catQuery,
      (snap) => setFsCatalogs(snap.docs.map((d) => d.data() as CatalogDoc)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'catalogs')
    );

    const kbQuery = isAdmin
      ? query(collection(db, 'knowledge_base'))
      : query(collection(db, 'knowledge_base'), where('isPublished', '==', true));

    const unsubKb = onSnapshot(
      kbQuery,
      (snap) => setFsKnowledge(snap.docs.map((d) => d.data() as KnowledgeDoc)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'knowledge_base')
    );

    const profileQuery = isAdmin
      ? query(collection(db, 'site_settings'))
      : query(collection(db, 'site_settings'), where('isPublished', '==', true));

    const unsubProfile = onSnapshot(
      profileQuery,
      (snap) => {
        const found = snap.docs.find((d) => d.id === 'consultant_profile')?.data() as ConsultantProfile | undefined;
        setFsProfile(found || null);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'site_settings')
    );

    return () => {
      unsubVehicles();
      unsubAcc();
      unsubCat();
      unsubKb();
      unsubProfile();
    };
  }, [authReady, isAdmin]);

  // Admin-only listeners: leads, sync_drafts, sync_schedules
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setLeads([]);
      setSyncDrafts([]);
      return;
    }
    const unsubLeads = onSnapshot(
      collection(db, 'leads'),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as LeadSubmission);
        rows.sort((a, b) => b.id.localeCompare(a.id));
        setLeads(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'leads')
    );

    const unsubDrafts = onSnapshot(
      collection(db, 'vehicle_sync_drafts'),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as VehicleSyncDraft);
        rows.sort((a, b) => b.id.localeCompare(a.id));
        setSyncDrafts(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'vehicle_sync_drafts')
    );

    const unsubSchedule = onSnapshot(
      collection(db, 'sync_schedules'),
      (snap) => {
        const found = snap.docs.find((d) => d.id === 'default_schedule')?.data() as SyncScheduleConfig | undefined;
        if (found) {
          setSyncSchedule(found);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sync_schedules')
    );

    return () => {
      unsubLeads();
      unsubDrafts();
      unsubSchedule();
    };
  }, [authReady, isAdmin]);

  // Merge Firestore documents safely over baseline dataset with schema normalization
  const vehicles = useMemo(() => {
    const baselineMap = new Map<string, Vehicle>();
    for (const v of INITIAL_VEHICLES) baselineMap.set(v.id, v);

    if (fsVehicles.length === 0) return INITIAL_VEHICLES;

    const merged = new Map<string, Vehicle>();
    for (const v of INITIAL_VEHICLES) merged.set(v.id, v);
    for (const raw of fsVehicles) {
      const base = baselineMap.get(raw.id);
      merged.set(raw.id, normalizeVehicle(raw, base));
    }

    return Array.from(merged.values())
      .filter((v) => isAdmin || (v.isPublished && v.verificationStatus !== 'pending_review'))
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  }, [fsVehicles, isAdmin]);

  const accessories = useMemo(() => {
    if (fsAccessories.length === 0) return INITIAL_ACCESSORIES;
    const map = new Map<string, Accessory>();
    for (const a of INITIAL_ACCESSORIES) map.set(a.id, a);
    for (const a of fsAccessories) map.set(a.id, a);
    return Array.from(map.values()).filter((a) => isAdmin || a.isPublished);
  }, [fsAccessories, isAdmin]);

  const catalogs = useMemo(() => {
    if (fsCatalogs.length === 0) return INITIAL_CATALOGS;
    const map = new Map<string, CatalogDoc>();
    for (const c of INITIAL_CATALOGS) map.set(c.id, c);
    for (const c of fsCatalogs) {
      map.set(c.id, {
        ...c,
        modelYear: c.modelYear || '依型錄標示為準',
        verificationStatus: c.verificationStatus || 'verified',
      });
    }
    return Array.from(map.values()).filter((c) => isAdmin || c.isPublished);
  }, [fsCatalogs, isAdmin]);

  const knowledgeDocs = useMemo(() => {
    if (fsKnowledge.length === 0) return INITIAL_KNOWLEDGE_DOCS;
    const map = new Map<string, KnowledgeDoc>();
    for (const k of INITIAL_KNOWLEDGE_DOCS) map.set(k.id, k);
    for (const k of fsKnowledge) map.set(k.id, k);
    return Array.from(map.values()).filter((k) => isAdmin || k.isPublished);
  }, [fsKnowledge, isAdmin]);

  const consultantProfile = useMemo(() => {
    if (!fsProfile) return INITIAL_CONSULTANT_PROFILE;
    return {
      ...INITIAL_CONSULTANT_PROFILE,
      ...fsProfile,
      careerHistory:
        Array.isArray(fsProfile.careerHistory) && fsProfile.careerHistory.length > 0
          ? fsProfile.careerHistory
          : INITIAL_CONSULTANT_PROFILE.careerHistory,
    };
  }, [fsProfile]);

  const loginAdmin = async () => {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user.email !== ADMIN_EMAIL) {
      await signOut(auth);
      throw new Error(`此帳號 (${result.user.email}) 非授權管理員，請使用管理員 Google 帳號 (${ADMIN_EMAIL}) 登入。`);
    }
  };

  const logoutAdmin = async () => {
    await signOut(auth);
  };

  const toggleCompareId = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const setCompareSlot = (slotIndex: number, vehicleId: string) => {
    setCompareIds((prev) => {
      const next = [...prev];
      while (next.length <= slotIndex) next.push(vehicles[0]?.id || 'corolla-cross');
      next[slotIndex] = vehicleId;
      return next.slice(0, 3);
    });
  };

  const toggleAccessoryId = (id: string) => {
    setSelectedAccessoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const clearAccessories = () => setSelectedAccessoryIds([]);

  const openBookingWithPrefill = (prefill: BookingPrefill) => {
    setBookingPrefill(prefill);
    const el = document.getElementById('consultant-booking');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const saveVehicle = async (v: Vehicle) => {
    const id = sanitizeId(v.id);
    const payload = buildVehicleFirestorePayload({
      ...v,
      id,
      lastUpdatedAt: v.lastUpdatedAt || todayDateStr(),
    });
    try {
      await setDoc(doc(db, 'vehicles', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `vehicles/${id}`);
    }
  };

  const deleteVehicle = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'vehicles', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `vehicles/${id}`);
    }
  };

  const saveAccessory = async (a: Accessory) => {
    const id = sanitizeId(a.id);
    const payload = {
      id,
      name: a.name.trim().slice(0, 120),
      category: a.category,
      price: Math.max(0, Math.min(5000000, Number(a.price) || 0)),
      description: a.description.trim().slice(0, 600),
      compatibleModels: a.compatibleModels.slice(0, 30).map((m) => String(m).slice(0, 60)),
      imageUrl: a.imageUrl.trim().slice(0, 1000),
      packageTier: a.packageTier,
      isPublished: Boolean(a.isPublished),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'accessories', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `accessories/${id}`);
    }
  };

  const deleteAccessory = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'accessories', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `accessories/${id}`);
    }
  };

  const saveCatalog = async (c: CatalogDoc) => {
    const id = sanitizeId(c.id);
    const payload = {
      id,
      title: c.title.trim().slice(0, 150),
      vehicleId: c.vehicleId.trim().slice(0, 128),
      vehicleName: c.vehicleName.trim().slice(0, 100),
      modelYear: (c.modelYear || '依型錄標示為準').trim().slice(0, 60),
      fileUrl: c.fileUrl.trim().slice(0, 1000),
      fileSizeLabel: c.fileSizeLabel.trim().slice(0, 40),
      summaryText: c.summaryText.trim().slice(0, 8000),
      verificationStatus: c.verificationStatus === 'pending_review' ? 'pending_review' : 'verified',
      isPublished: Boolean(c.isPublished),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'catalogs', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `catalogs/${id}`);
    }
  };

  const deleteCatalog = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'catalogs', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `catalogs/${id}`);
    }
  };

  const saveKnowledgeDoc = async (k: KnowledgeDoc) => {
    const id = sanitizeId(k.id);
    const payload = {
      id,
      title: k.title.trim().slice(0, 150),
      category: k.category,
      content: k.content.trim().slice(0, 15000),
      sourceLabel: k.sourceLabel.trim().slice(0, 120),
      sourceUrl: k.sourceUrl.trim().slice(0, 500),
      isPublished: Boolean(k.isPublished),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'knowledge_base', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `knowledge_base/${id}`);
    }
  };

  const deleteKnowledgeDoc = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'knowledge_base', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `knowledge_base/${id}`);
    }
  };

  const submitLead = async (lead: Omit<LeadSubmission, 'id' | 'status' | 'createdAt'>) => {
    const id = `lead-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const payload = {
      id,
      customerName: lead.customerName.trim().slice(0, 80),
      phone: lead.phone.trim().slice(0, 30),
      lineId: lead.lineId.trim().slice(0, 60),
      inquiryType: lead.inquiryType,
      vehicleName: lead.vehicleName.trim().slice(0, 100),
      trimName: lead.trimName.trim().slice(0, 100),
      preferredDate: lead.preferredDate.trim().slice(0, 40),
      notes: lead.notes.trim().slice(0, 1000),
      status: 'new',
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'leads', id), payload);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `leads/${id}`);
    }
  };

  const updateLeadStatus = async (lead: LeadSubmission, status: LeadSubmission['status'], notes: string) => {
    try {
      await updateDoc(doc(db, 'leads', lead.id), {
        status,
        notes: notes.slice(0, 1000),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
    }
  };

  const saveConsultantProfile = async (p: ConsultantProfile) => {
    const id = 'consultant_profile';
    const payload = {
      id,
      advisorName: p.advisorName.trim().slice(0, 60) || INITIAL_CONSULTANT_PROFILE.advisorName,
      advisorEnglish: p.advisorEnglish.trim().slice(0, 60),
      branch: p.branch.trim().slice(0, 100),
      phone: p.phone.trim().slice(0, 30),
      lineId: p.lineId.trim().slice(0, 60),
      lineUrl: p.lineUrl.trim().slice(0, 300),
      messengerUrl: p.messengerUrl.trim().slice(0, 300),
      portraitUrl: p.portraitUrl.trim().slice(0, 1000) || INITIAL_CONSULTANT_PROFILE.portraitUrl,
      bioHeadline: p.bioHeadline.trim().slice(0, 160),
      bioSummary: p.bioSummary.trim().slice(0, 800),
      careerHistory: p.careerHistory.slice(0, 10).map((c) => ({
        role: String(c.role || '').slice(0, 80),
        period: String(c.period || '').slice(0, 80),
        summary: String(c.summary || '').slice(0, 300),
      })),
      isPublished: true,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'site_settings', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `site_settings/${id}`);
    }
  };

  const seedBaselineToFirestore = async () => {
    const batch = writeBatch(db);
    for (const v of INITIAL_VEHICLES) {
      batch.set(doc(db, 'vehicles', v.id), buildVehicleFirestorePayload(v));
    }
    for (const a of INITIAL_ACCESSORIES) {
      batch.set(doc(db, 'accessories', a.id), { ...a, updatedAt: serverTimestamp() });
    }
    for (const c of INITIAL_CATALOGS) {
      batch.set(doc(db, 'catalogs', c.id), {
        id: c.id,
        title: c.title,
        vehicleId: c.vehicleId,
        vehicleName: c.vehicleName,
        modelYear: c.modelYear,
        fileUrl: c.fileUrl,
        fileSizeLabel: c.fileSizeLabel,
        summaryText: c.summaryText,
        verificationStatus: c.verificationStatus,
        isPublished: c.isPublished,
        updatedAt: serverTimestamp(),
      });
    }
    for (const k of INITIAL_KNOWLEDGE_DOCS) {
      batch.set(doc(db, 'knowledge_base', k.id), { ...k, updatedAt: serverTimestamp() });
    }
    batch.set(doc(db, 'site_settings', 'consultant_profile'), {
      ...consultantProfile,
      isPublished: true,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch-seed');
    }
  };

  const uploadAdminFile = async (
    file: File,
    kind: 'photo' | 'catalog' | 'portrait',
    extractSummary = false,
    meta?: { vehicleId?: string; vehicleName?: string }
  ): Promise<UploadAdminResult> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員 Google 帳號後再上傳檔案。');
    }
    const token = await auth.currentUser.getIdToken();
    const rawBase64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('讀取檔案失敗'));
      reader.readAsDataURL(file);
    });

    const isPdf = kind === 'catalog' || file.type === 'application/pdf';
    let finalDataUrl = rawBase64Data;
    let finalMimeType = isPdf ? 'application/pdf' : file.type || 'image/jpeg';

    if (!isPdf) {
      const prepared = await prepareImagePayloadForCloud(rawBase64Data, finalMimeType);
      finalDataUrl = prepared.dataUrl;
      finalMimeType = prepared.mimeType;
    }

    const cleanBase64 = finalDataUrl.includes(',') ? finalDataUrl.split(',')[1] || '' : finalDataUrl;
    const byteSize = Math.max(1, Math.min(16000000, Math.floor((cleanBase64.length * 3) / 4)));
    const safeFileName = (file.name || (isPdf ? 'catalog.pdf' : 'vehicle.jpg')).slice(0, 150);
    const mediaId = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const CHUNK_SIZE = 550000;

    // 1. Persist permanently into Firestore cloud_media so assets NEVER vanish across Cloud Run restarts
    try {
      if (cleanBase64.length <= CHUNK_SIZE) {
        await setDoc(doc(db, 'cloud_media', mediaId), {
          id: mediaId,
          fileName: safeFileName,
          mimeType: finalMimeType,
          base64Data: cleanBase64,
          chunkCount: 0,
          byteSize,
          isPublished: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const chunks: string[] = [];
        for (let offset = 0; offset < cleanBase64.length; offset += CHUNK_SIZE) {
          chunks.push(cleanBase64.slice(offset, offset + CHUNK_SIZE));
        }
        if (chunks.length > 45) {
          throw new Error('PDF 檔案過大，請壓縮至 15MB 以內再上傳。');
        }
        for (let i = 0; i < chunks.length; i += 4) {
          const batch = writeBatch(db);
          const group = chunks.slice(i, i + 4);
          group.forEach((chunkStr, groupIdx) => {
            const chunkIdx = i + groupIdx;
            const chunkId = `${mediaId}_chunk_${chunkIdx}`;
            batch.set(doc(db, 'cloud_media', chunkId), {
              id: chunkId,
              fileName: `${safeFileName.slice(0, 120)}.part${chunkIdx}`,
              mimeType: 'application/octet-stream',
              base64Data: chunkStr,
              chunkCount: 0,
              byteSize: Math.max(1, chunkStr.length),
              isPublished: true,
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        await setDoc(doc(db, 'cloud_media', mediaId), {
          id: mediaId,
          fileName: safeFileName,
          mimeType: finalMimeType,
          base64Data: '',
          chunkCount: chunks.length,
          byteSize,
          isPublished: true,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `cloud_media/${mediaId}`);
    }

    // 2. Warm server cache & optionally run Gemini PDF extraction
    const resp = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        mediaId,
        filename: safeFileName,
        mimeType: finalMimeType,
        base64Data: finalDataUrl,
        kind,
        extractSummary,
        vehicleId: meta?.vehicleId,
        vehicleName: meta?.vehicleName,
      }),
    });

    const data = (await resp.json()) as {
      fileUrl?: string;
      fileSizeLabel?: string;
      extractedSummary?: string;
      extractedDraft?: VehicleSyncDraft | null;
      aiExtractionNote?: string;
      error?: string;
    };
    if (!resp.ok || !data.fileUrl) {
      throw new Error(data.error || '檔案上傳失敗');
    }
    return {
      fileUrl: data.fileUrl,
      fileSizeLabel: data.fileSizeLabel || `${Math.max(1, Math.round(byteSize / 1024))} KB`,
      extractedSummary: data.extractedSummary || '',
      extractedDraft: data.extractedDraft || null,
      aiExtractionNote: data.aiExtractionNote || '',
    };
  };

  const saveSyncDraft = async (draft: VehicleSyncDraft) => {
    const id = sanitizeId(draft.id);
    const payload = buildSyncDraftPayload({ ...draft, id });
    try {
      await setDoc(doc(db, 'vehicle_sync_drafts', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `vehicle_sync_drafts/${id}`);
    }
  };

  // Single-vehicle Gemini + Google Search sync -> strictly creates pending_review draft (NEVER auto-publishes)
  const triggerVehicleSync = async (vehicle: Vehicle): Promise<VehicleSyncDraft> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員 Google 帳號後再執行即時官方查核。');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/ai/sync-vehicle', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        officialSourceUrl: vehicle.officialSourceUrl,
      }),
    });
    const data = (await resp.json()) as {
      draft?: VehicleSyncDraft;
      error?: string;
    };
    if (!resp.ok || !data.draft) {
      throw new Error(data.error || '官方資料查核失敗，請稍後再試。');
    }
    const draftToSave: VehicleSyncDraft = {
      ...data.draft,
      status: 'pending_review',
    };
    await saveSyncDraft(draftToSave);
    return draftToSave;
  };

  // Explicit admin approval merges draft into live vehicles collection and marks draft approved
  const approveAndPublishDraft = async (draft: VehicleSyncDraft) => {
    const targetVehicle =
      vehicles.find((v) => v.id === draft.vehicleId) ||
      vehicles.find((v) => v.name.toLowerCase() === draft.vehicleName.toLowerCase());

    const today = todayDateStr();

    if (targetVehicle) {
      const updated: Vehicle = {
        ...targetVehicle,
        modelYear:
          draft.modelYear && draft.modelYear !== '待原廠確認' ? draft.modelYear : targetVehicle.modelYear,
        manufactureYear:
          draft.manufactureYear && draft.manufactureYear !== '待原廠確認'
            ? draft.manufactureYear
            : targetVehicle.manufactureYear,
        generation:
          draft.generation && draft.generation !== '待原廠確認'
            ? draft.generation
            : targetVehicle.generation,
        dimensions:
          draft.dimensions && draft.dimensions !== '待原廠確認'
            ? draft.dimensions
            : targetVehicle.dimensions,
        warranty:
          draft.warranty && draft.warranty !== '待原廠確認' ? draft.warranty : targetVehicle.warranty,
        startingPrice: draft.startingPrice > 0 ? draft.startingPrice : targetVehicle.startingPrice,
        priceStatus: draft.startingPrice > 0 ? 'official' : targetVehicle.priceStatus,
        colors: draft.colors.length > 0 ? draft.colors : targetVehicle.colors,
        trims: draft.trims.length > 0 ? draft.trims : targetVehicle.trims,
        officialSourceLabel: draft.sourceLabel || targetVehicle.officialSourceLabel,
        officialSourceUrl: draft.sourceUrl || targetVehicle.officialSourceUrl,
        verificationStatus: 'verified',
        lastUpdatedAt: today,
        lastVerifiedAt: today,
        isPublished: true,
      };
      await saveVehicle(updated);
    }

    await saveSyncDraft({
      ...draft,
      status: 'approved',
    });
  };

  const discardDraft = async (draftId: string) => {
    try {
      await deleteDoc(doc(db, 'vehicle_sync_drafts', sanitizeId(draftId)));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `vehicle_sync_drafts/${draftId}`);
    }
  };

  const updateSyncSchedule = async (enabled: boolean, cadence: SyncScheduleConfig['cadence']) => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/sync/schedule', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled, cadence }),
    });
    const data = (await resp.json()) as AuditRunResult & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || '排程設定更新失敗');
    }

    const nextConfig: SyncScheduleConfig = {
      id: 'default_schedule',
      enabled: data.enabled,
      cadence: data.cadence,
      lastRunAt: data.lastRunAt || syncSchedule.lastRunAt,
      lastRunStatus: data.lastRunStatus,
      checkedCount: data.checkedCount,
    };
    setSyncSchedule(nextConfig);
    try {
      await setDoc(doc(db, 'sync_schedules', 'default_schedule'), {
        ...nextConfig,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'sync_schedules/default_schedule');
    }
  };

  const runScheduledAudit = async (targetModelName?: string): Promise<AuditRunResult> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/sync/run-audit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ targetModelName }),
    });
    const data = (await resp.json()) as AuditRunResult & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || '官方巡檢執行失敗');
    }

    const nextConfig: SyncScheduleConfig = {
      id: 'default_schedule',
      enabled: data.enabled,
      cadence: data.cadence,
      lastRunAt: data.lastRunAt,
      lastRunStatus: data.lastRunStatus,
      checkedCount: data.checkedCount,
    };
    setSyncSchedule(nextConfig);
    setLastAuditSummary(data.lastCheckSummary || '');
    setLastAuditSources(data.lastSources || []);

    try {
      await setDoc(doc(db, 'sync_schedules', 'default_schedule'), {
        ...nextConfig,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'sync_schedules/default_schedule');
    }
    return data;
  };

  const verifyImageUrl = async (url: string): Promise<{ ok: boolean; contentType?: string }> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/admin/verify-image-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ url }),
    });
    const data = (await resp.json()) as { ok?: boolean; contentType?: string; error?: string };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || '圖片網址驗證失敗');
    }
    return { ok: true, contentType: data.contentType };
  };

  const fetchApiLogs = async (): Promise<ApiUsageReport> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/admin/api-logs', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await resp.json()) as ApiUsageReport & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || '讀取 API 使用紀錄失敗');
    }
    return data;
  };

  const clearApiCache = async (): Promise<number> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/admin/api-cache/clear', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await resp.json()) as { cleared?: number; error?: string };
    if (!resp.ok) {
      throw new Error(data.error || '清除快取失敗');
    }
    return Number(data.cleared || 0);
  };

  const fetchDeployStatus = async (): Promise<DeployStatusReport> => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/admin/deploy-status', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await resp.json()) as DeployStatusReport & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || '檢查正式發布狀態失敗');
    }
    return data;
  };

  const updateAiControl = async (aiManualPaused: boolean, monthlyAlertThreshold: number) => {
    if (!auth.currentUser) {
      throw new Error('請先登入管理員帳號');
    }
    const clampedThreshold = Math.max(10, Math.min(50000, Math.round(Number(monthlyAlertThreshold) || 1500)));
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch('/api/admin/ai-control', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ aiManualPaused, monthlyAlertThreshold: clampedThreshold }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || '更新 AI 成本保護開關失敗');
    }
    try {
      await setDoc(doc(db, 'ai_controls', 'global'), {
        id: 'global',
        aiManualPaused: Boolean(aiManualPaused),
        monthlyAlertThreshold: clampedThreshold,
        updatedBy: String(auth.currentUser.email || ADMIN_EMAIL).slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'ai_controls/global');
    }
  };

  return (
    <ShowroomContext.Provider
      value={{
        theme,
        toggleTheme,
        user,
        authReady,
        isAdmin,
        firestoreConnected,
        loginAdmin,
        logoutAdmin,
        vehicles,
        accessories,
        catalogs,
        knowledgeDocs,
        consultantProfile,
        leads,
        syncDrafts,
        syncSchedule,
        lastAuditSummary,
        lastAuditSources,
        isUsingFirestoreVehicles: fsVehicles.length > 0,
        compareIds,
        toggleCompareId,
        setCompareSlot,
        selectedAccessoryIds,
        toggleAccessoryId,
        clearAccessories,
        activeVehicleModalId,
        setActiveVehicleModalId,
        financePresetPrice,
        setFinancePresetPrice,
        bookingPrefill,
        openBookingWithPrefill,
        saveVehicle,
        deleteVehicle,
        saveAccessory,
        deleteAccessory,
        saveCatalog,
        deleteCatalog,
        saveKnowledgeDoc,
        deleteKnowledgeDoc,
        saveConsultantProfile,
        submitLead,
        updateLeadStatus,
        seedBaselineToFirestore,
        uploadAdminFile,
        triggerVehicleSync,
        saveSyncDraft,
        approveAndPublishDraft,
        discardDraft,
        updateSyncSchedule,
        runScheduledAudit,
        verifyImageUrl,
        fetchApiLogs,
        clearApiCache,
        fetchDeployStatus,
        updateAiControl,
      }}
    >
      {children}
    </ShowroomContext.Provider>
  );
};

export function useShowroom() {
  const ctx = useContext(ShowroomContext);
  if (!ctx) throw new Error('useShowroom must be used inside ShowroomProvider');
  return ctx;
}
