import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  BookOpen,
  Car,
  Check,
  Clock,
  Cloud,
  Database,
  ExternalLink,
  FileText,
  FolderUp,
  Globe,
  Loader2,
  LogOut,
  Plus,
  Power,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useShowroom } from '../context/ShowroomContext';
import { ASSET_IMAGES, OFFICIAL_SOURCE_LABEL } from '../data/toyotaLineup';
import { ANGLE_META, createDefaultAngleImages, VehicleImageGuard } from './VehicleImageGuard';
import { PdfBatchImporter } from './PdfBatchImporterModal';
import { WebsiteQrShareCard } from './WebsiteQrShareCard';
import type {
  Accessory,
  ApiUsageReport,
  ConsultantProfile,
  DeployStatusReport,
  ImageAngle,
  KnowledgeDoc,
  LeadSubmission,
  SyncScheduleConfig,
  Vehicle,
  VehicleCategory,
  VehicleImageAsset,
  VehicleTrim,
} from '../types';

type AdminTab =
  | 'sync'
  | 'pdf-import'
  | 'vehicles'
  | 'profile'
  | 'accessories'
  | 'catalogs'
  | 'knowledge'
  | 'leads'
  | 'api-logs';

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export const AdminDashboard: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const {
    user,
    isAdmin,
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
    saveVehicle,
    deleteVehicle,
    saveAccessory,
    deleteAccessory,
    saveCatalog,
    deleteCatalog,
    saveKnowledgeDoc,
    deleteKnowledgeDoc,
    saveConsultantProfile,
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
  } = useShowroom();

  const [activeTab, setActiveTab] = useState<AdminTab>('sync');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Sync & staging queue state
  const [syncTargetId, setSyncTargetId] = useState<string>(vehicles[0]?.id || 'rav4');
  const [scheduleEnabled, setScheduleEnabled] = useState<boolean>(syncSchedule.enabled);
  const [scheduleCadence, setScheduleCadence] = useState<SyncScheduleConfig['cadence']>(syncSchedule.cadence);

  // Vehicle editor & completeness/inventory quick-edit state
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehiclesViewMode, setVehiclesViewMode] = useState<'cards' | 'inventory'>('cards');
  const [onlyIncompletePhotos, setOnlyIncompletePhotos] = useState(false);
  const [quickEditDrafts, setQuickEditDrafts] = useState<
    Record<
      string,
      {
        inventoryStatus: Vehicle['inventoryStatus'];
        startingPrice: number;
        promoNote: string;
      }
    >
  >({});
  const [savingQuickId, setSavingQuickId] = useState<string | null>(null);
  const [activeEditAngle, setActiveEditAngle] = useState<ImageAngle>('front');
  const [colorsText, setColorsText] = useState('');
  const [pkgStandardItems, setPkgStandardItems] = useState('');
  const [pkgDeluxeItems, setPkgDeluxeItems] = useState('');
  const [pkgMultimediaItems, setPkgMultimediaItems] = useState('');

  // Consultant profile editor state
  const [profileForm, setProfileForm] = useState<ConsultantProfile>(consultantProfile);

  // Accessory editor state
  const [editingAcc, setEditingAcc] = useState<Accessory | null>(null);
  const [accModelsText, setAccModelsText] = useState('');

  // Catalog upload state
  const [catTitle, setCatTitle] = useState('');
  const [catVehicleId, setCatVehicleId] = useState('corolla-cross');
  const [catVehicleName, setCatVehicleName] = useState('COROLLA CROSS');
  const [catModelYear, setCatModelYear] = useState('2026 年式');
  const [catSummary, setCatSummary] = useState('');
  const [catFile, setCatFile] = useState<File | null>(null);
  const [extractPdfWithAi, setExtractPdfWithAi] = useState(false);
  const [alsoAddToKb, setAlsoAddToKb] = useState(true);
  const [catVerified, setCatVerified] = useState(false);

  // Knowledge editor state
  const [editingKb, setEditingKb] = useState<KnowledgeDoc | null>(null);

  // API logs & Deploy status state
  const [apiLogsReport, setApiLogsReport] = useState<ApiUsageReport | null>(null);
  const [deployStatus, setDeployStatus] = useState<DeployStatusReport | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [deployLoading, setDeployLoading] = useState(false);
  const [monthlyThresholdInput, setMonthlyThresholdInput] = useState<number>(1500);

  useEffect(() => {
    setProfileForm(JSON.parse(JSON.stringify(consultantProfile)));
  }, [consultantProfile, isOpen]);

  useEffect(() => {
    setScheduleEnabled(syncSchedule.enabled);
    setScheduleCadence(syncSchedule.cadence);
  }, [syncSchedule]);

  const loadApiAndDeployPanels = useCallback(async () => {
    setLogsLoading(true);
    setDeployLoading(true);
    try {
      const [logsRes, deployRes] = await Promise.allSettled([fetchApiLogs(), fetchDeployStatus()]);
      if (logsRes.status === 'fulfilled') {
        setApiLogsReport(logsRes.value);
        setMonthlyThresholdInput(logsRes.value.monthlyAlertThreshold || 1500);
      } else {
        setErrorMsg(logsRes.reason instanceof Error ? logsRes.reason.message : '讀取 API 紀錄失敗');
      }
      if (deployRes.status === 'fulfilled') {
        setDeployStatus(deployRes.value);
      } else {
        setErrorMsg(deployRes.reason instanceof Error ? deployRes.reason.message : '讀取發布狀態失敗');
      }
    } finally {
      setLogsLoading(false);
      setDeployLoading(false);
    }
  }, [fetchApiLogs, fetchDeployStatus]);

  useEffect(() => {
    if (isOpen && isAdmin && activeTab === 'api-logs') {
      void loadApiAndDeployPanels();
    }
  }, [isOpen, isAdmin, activeTab, loadApiAndDeployPanels]);

  const photoStats = useMemo(() => {
    let totalVerifiedAngles = 0;
    let completeVehiclesCount = 0;
    for (const v of vehicles) {
      const verified = (v.angleImages || []).filter((a) => a.verified && a.url).length;
      totalVerifiedAngles += verified;
      if (verified >= 5) completeVehiclesCount += 1;
    }
    return {
      totalVerifiedAngles,
      totalRequiredAngles: vehicles.length * 5,
      completeVehiclesCount,
    };
  }, [vehicles]);

  const staleOrPendingVehicles = useMemo(() => {
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    return vehicles
      .map((v) => {
        const reasons: string[] = [];
        if (v.verificationStatus === 'pending_review') reasons.push('待管理員覆核');
        if (
          v.modelYear.includes('待原廠確認') ||
          v.manufactureYear.includes('待原廠確認') ||
          v.generation.includes('待原廠確認') ||
          v.startingPrice === 0
        ) {
          reasons.push('年式／出廠年／起價待原廠確認');
        }
        const verifiedTs = v.lastVerifiedAt ? Date.parse(v.lastVerifiedAt) : NaN;
        if (!Number.isFinite(verifiedTs) || now - verifiedTs > thirtyDaysMs) {
          reasons.push(v.lastVerifiedAt ? `距上次查核已逾 30 天 (${v.lastVerifiedAt})` : '尚未記錄查核日期');
        }
        return { vehicle: v, reasons };
      })
      .filter((item) => item.reasons.length > 0);
  }, [vehicles]);

  if (!isOpen) return null;

  const pendingDrafts = syncDrafts.filter((d) => d.status === 'pending_review');

  const notify = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const handleLogin = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await loginAdmin();
      notify('已驗證管理員身份並連線至 toyota-niel-ai 資料庫。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登入失敗');
    } finally {
      setBusy(false);
    }
  };

  const openVehicleEditor = (v?: Vehicle) => {
    const today = todayStr();
    const target: Vehicle = v
      ? JSON.parse(JSON.stringify(v))
      : {
          id: `model-${Date.now()}`,
          name: '',
          subtitle: '',
          category: 'SUV',
          powertrain: '油電 Hybrid',
          generation: '待原廠確認',
          modelYear: '2026 年式',
          manufactureYear: '待原廠確認',
          dimensions: '待原廠確認',
          warranty: '新車 4 年或 12 萬公里基本保證（以和泰官網最新公告為準）',
          startingPrice: 0,
          priceStatus: 'pending_update',
          priceNote: '建議售價依台灣官網公告或門市專案為準',
          inventoryStatus: '交期請洽顧問',
          promoNote: '',
          imageUrl: '',
          hasCustomPhoto: false,
          angleImages: createDefaultAngleImages({
            model: '新車型',
            modelYear: '2026 年式',
            generation: '待原廠確認',
          }),
          colors: ['雪貂白', '極光銀', '檀木黑'],
          trims: [
            {
              name: '標準等級',
              powertrain: '依原廠規格',
              price: 0,
              engineSpec: '待原廠確認',
              horsepower: '待原廠確認',
              fuelEconomy: '待原廠確認',
              safetyFeatures: 'Toyota Safety Sense',
              highlights: '',
            },
          ],
          packages: {
            standard: { title: '原車標配', priceDelta: 0, items: ['原廠標準配備'] },
            deluxe: { title: '精裝版', priceDelta: 0, items: ['品牌隔熱紙', '雙鏡行車記錄器'] },
            multimedia: { title: '影音精裝版', priceDelta: 0, items: ['精裝版全套＋影音主機升級'] },
          },
          ownerFeedbackSummary: '',
          officialSourceLabel: OFFICIAL_SOURCE_LABEL,
          officialSourceUrl: 'https://www.toyota.com.tw/',
          verificationStatus: 'pending_review',
          lastUpdatedAt: today,
          lastVerifiedAt: today,
          isPublished: false,
          sortOrder: vehicles.length + 1,
        };
    if (!Array.isArray(target.angleImages) || target.angleImages.length < 5) {
      target.angleImages = createDefaultAngleImages({
        model: target.name || 'TOYOTA 車款',
        modelYear: target.modelYear || '待原廠確認',
        generation: target.generation || '待原廠確認',
        sourceUrl: target.officialSourceUrl,
      });
    }
    setEditingVehicle(target);
    setActiveEditAngle('front');
    setColorsText(target.colors.join('、'));
    setPkgStandardItems(target.packages.standard.items.join('\n'));
    setPkgDeluxeItems(target.packages.deluxe.items.join('\n'));
    setPkgMultimediaItems(target.packages.multimedia.items.join('\n'));
  };

  const updateVehicleAngleAsset = (angle: ImageAngle, patch: Partial<VehicleImageAsset>) => {
    if (!editingVehicle) return;
    const nextAngles = editingVehicle.angleImages.map((item) =>
      item.angle === angle ? { ...item, ...patch } : item
    );
    const front = nextAngles.find((a) => a.angle === 'front' && a.verified && a.url);
    const anyVerified = front || nextAngles.find((a) => a.verified && a.url);
    setEditingVehicle({
      ...editingVehicle,
      angleImages: nextAngles,
      imageUrl: anyVerified ? anyVerified.url : '',
      hasCustomPhoto: Boolean(anyVerified),
    });
  };

  const handleAnglePhotoUpload = async (angle: ImageAngle, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingVehicle) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await uploadAdminFile(file, 'photo', false);
      updateVehicleAngleAsset(angle, {
        url: res.fileUrl,
        brand: 'TOYOTA',
        model: editingVehicle.name,
        modelYear: editingVehicle.modelYear,
        generation: editingVehicle.generation,
        sourceLabel: editingVehicle.officialSourceLabel || '管理員上傳台灣原廠實車照片',
        sourceUrl: editingVehicle.officialSourceUrl || 'https://www.toyota.com.tw/',
        verified: true,
        uploadedAt: todayStr(),
      });
      notify(`已上傳「${ANGLE_META.find((m) => m.angle === angle)?.label}」實車圖，請點擊「儲存車款資料」發布。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '照片上傳失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAngleUrl = async (angle: ImageAngle) => {
    if (!editingVehicle) return;
    const target = editingVehicle.angleImages.find((a) => a.angle === angle);
    if (!target?.url.trim()) {
      setErrorMsg('請先填入圖片網址再執行驗證。');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await verifyImageUrl(target.url.trim());
      updateVehicleAngleAsset(angle, {
        brand: 'TOYOTA',
        model: editingVehicle.name,
        modelYear: editingVehicle.modelYear,
        generation: editingVehicle.generation,
        verified: true,
        uploadedAt: todayStr(),
      });
      notify('外部官方圖片網址連線與格式驗證通過，已標記為已核對圖資。');
    } catch (err) {
      updateVehicleAngleAsset(angle, { verified: false });
      setErrorMsg(err instanceof Error ? err.message : '圖片網址驗證失敗');
    } finally {
      setBusy(false);
    }
  };

  const parseLines = (raw: string, fallback: string[]) => {
    const lines = raw
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return lines.length > 0 ? lines : fallback;
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const parsedColors = colorsText
        .split(/[,，、\n]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      const updatedPackages = {
        standard: {
          ...editingVehicle.packages.standard,
          items: parseLines(pkgStandardItems, ['原廠標準配備']),
        },
        deluxe: {
          ...editingVehicle.packages.deluxe,
          items: parseLines(pkgDeluxeItems, ['精裝配備方案']),
        },
        multimedia: {
          ...editingVehicle.packages.multimedia,
          items: parseLines(pkgMultimediaItems, ['影音精裝升級方案']),
        },
      };
      const syncedAngles = editingVehicle.angleImages.map((a) => ({
        ...a,
        brand: 'TOYOTA',
        model: editingVehicle.name,
        modelYear: editingVehicle.modelYear,
        generation: editingVehicle.generation,
      }));
      const verifiedFront = syncedAngles.find((a) => a.angle === 'front' && a.verified && a.url);
      const anyVerified = verifiedFront || syncedAngles.find((a) => a.verified && a.url);
      await saveVehicle({
        ...editingVehicle,
        angleImages: syncedAngles,
        imageUrl: anyVerified ? anyVerified.url : '',
        hasCustomPhoto: Boolean(anyVerified),
        lastUpdatedAt: todayStr(),
        colors: parsedColors.length > 0 ? parsedColors : ['待原廠確認'],
        packages: updatedPackages,
      });
      setEditingVehicle(null);
      notify(`已更新 ${editingVehicle.name} 資料（含 5 視角圖資、年式與精裝配備）至 Firestore。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存車款失敗');
    } finally {
      setBusy(false);
    }
  };

  const handlePortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await uploadAdminFile(file, 'portrait', false);
      setProfileForm((prev) => ({ ...prev, portraitUrl: res.fileUrl }));
      notify('顧問個人形象照已上傳，請點擊「儲存顧問形象與聯絡資訊」發布。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '個人形象照上傳失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveConsultantProfile(profileForm);
      notify('已儲存顧問個人形象照、專業經歷與聯絡資訊至 Firestore！');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存顧問資料失敗');
    } finally {
      setBusy(false);
    }
  };

  const openAccEditor = (a?: Accessory) => {
    const target: Accessory = a
      ? JSON.parse(JSON.stringify(a))
      : {
          id: `acc-${Date.now()}`,
          name: '',
          category: '安全科技',
          price: 0,
          description: '',
          compatibleModels: ['全車系通用'],
          imageUrl: ASSET_IMAGES.accessoryKit,
          packageTier: '單選配件',
          isPublished: true,
        };
    setEditingAcc(target);
    setAccModelsText(target.compatibleModels.join('、'));
  };

  const handleAccPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingAcc) return;
    setBusy(true);
    try {
      const res = await uploadAdminFile(file, 'photo', false);
      setEditingAcc({ ...editingAcc, imageUrl: res.fileUrl });
      notify('配件圖片已上傳。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '配件圖片上傳失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAcc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAcc) return;
    setBusy(true);
    try {
      await saveAccessory({
        ...editingAcc,
        compatibleModels: accModelsText
          .split(/[,，、\n]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setEditingAcc(null);
      notify(`已儲存配件「${editingAcc.name}」。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存配件失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catFile || !catTitle.trim()) {
      setErrorMsg('請填寫型錄名稱並選擇 PDF 檔案。');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadAdminFile(catFile, 'catalog', extractPdfWithAi, {
        vehicleId: catVehicleId,
        vehicleName: catVehicleName,
      });
      const finalSummary =
        catSummary.trim() || uploaded.extractedSummary || '已上傳 PDF 電子型錄，歡迎線上瀏覽與下載。';
      const catalogId = `cat-${Date.now()}`;
      await saveCatalog({
        id: catalogId,
        title: catTitle.trim(),
        vehicleId: catVehicleId,
        vehicleName: catVehicleName,
        modelYear: catModelYear.trim() || '依型錄標示為準',
        fileUrl: uploaded.fileUrl,
        fileSizeLabel: uploaded.fileSizeLabel,
        summaryText: finalSummary,
        verificationStatus: catVerified ? 'verified' : 'pending_review',
        isPublished: true,
      });

      if (uploaded.extractedDraft) {
        await saveSyncDraft(uploaded.extractedDraft);
      }

      if (alsoAddToKb && finalSummary) {
        await saveKnowledgeDoc({
          id: `kb-${catalogId}`,
          title: `電子型錄摘要：${catTitle.trim()}`,
          category: '型錄摘要',
          content: finalSummary,
          sourceLabel: `${catVehicleName} PDF 電子型錄`,
          sourceUrl: uploaded.fileUrl,
          isPublished: true,
        });
      }

      setCatTitle('');
      setCatSummary('');
      setCatFile(null);
      if (uploaded.extractedDraft) {
        notify('PDF 已上傳並自動擷取規格草稿至「官方同步與審核」待審佇列，未經人工確認不會自動覆寫前台車價！');
      } else if (uploaded.aiExtractionNote) {
        notify(uploaded.aiExtractionNote);
      } else {
        notify('PDF 電子型錄已上傳並完成知識庫建檔！');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF 上傳失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerSingleSync = async (targetVehicle: Vehicle) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await triggerVehicleSync(targetVehicle);
      setActiveTab('sync');
      notify(`已完成「${targetVehicle.name}」台灣官網即時查核，草稿已放入待審核佇列（尚未自動發布）。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '即時官網查核失敗');
    } finally {
      setBusy(false);
    }
  };

  const openKbEditor = (k?: KnowledgeDoc) => {
    setEditingKb(
      k
        ? { ...k }
        : {
            id: `kb-${Date.now()}`,
            title: '',
            category: '台灣原廠規配',
            content: '',
            sourceLabel: `${consultantProfile.advisorName}｜${consultantProfile.branch}顧問筆記`,
            sourceUrl: 'https://www.toyota.com.tw/',
            isPublished: true,
          }
    );
  };

  const handleSaveKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKb) return;
    setBusy(true);
    try {
      await saveKnowledgeDoc(editingKb);
      setEditingKb(null);
      notify('已更新 AI 專屬知識庫條目。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存知識庫失敗');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="管理員後台控制台"
    >
      <div className="w-full max-w-6xl h-[100dvh] sm:h-[92vh] sm:rounded-2xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl">
        {/* Top bar */}
        <div className="px-4 sm:px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#EB0A1E] truncate">
              TOYOTA NIEL AI · 雲端管理後台 (toyota-niel-ai)
            </p>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
              顧問形象、車款價格、精裝配備、實車照與型錄管理
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={logoutAdmin}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>登出</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-300"
              aria-label="關閉後台"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!isAdmin ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-8 space-y-5 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#EB0A1E]/10 text-[#EB0A1E] flex items-center justify-center mx-auto">
                <Database className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  管理員身分驗證
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  請使用授權管理員 Google 帳號登入，即可即時更新顧問形象照、車價、優惠、庫存狀態、實車圖片、精裝配備、PDF 型錄與查看賞車預約名單。
                </p>
              </div>
              {user && !isAdmin && (
                <p className="text-xs text-[#EB0A1E]">
                  目前登入帳號 ({user.email}) 非授權管理員。
                </p>
              )}
              {errorMsg && <p className="text-xs text-[#EB0A1E]">{errorMsg}</p>}
              <button
                type="button"
                disabled={busy}
                onClick={handleLogin}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#EB0A1E] hover:bg-[#c80819] text-white text-sm font-semibold transition-colors"
              >
                {busy ? '驗證中...' : '使用 Google 帳號登入管理後台'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="px-4 sm:px-6 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/50">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {(
                  [
                    { key: 'sync', label: `年式提醒與審核 (${pendingDrafts.length})`, icon: RefreshCw },
                    { key: 'pdf-import', label: '原廠 PDF 批次回匯', icon: FolderUp },
                    { key: 'vehicles', label: `車款 5 視角與庫存 (${vehicles.length})`, icon: Car },
                    { key: 'profile', label: '顧問形象照', icon: UserCheck },
                    { key: 'accessories', label: `配件管理 (${accessories.length})`, icon: ShoppingBag },
                    { key: 'catalogs', label: `PDF 型錄 (${catalogs.length})`, icon: FileText },
                    { key: 'knowledge', label: `AI 知識庫 (${knowledgeDocs.length})`, icon: BookOpen },
                    { key: 'leads', label: `預約名單 (${leads.length})`, icon: Users },
                    { key: 'api-logs', label: 'API 成本與發布檢查', icon: Activity },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setActiveTab(t.key)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        activeTab === t.key
                          ? 'bg-[#EB0A1E] text-white'
                          : 'bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await seedBaselineToFirestore();
                    notify('已將全車系、顧問資料與知識庫基準同步至 Firestore！');
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : '同步失敗');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap self-start sm:self-auto shrink-0"
              >
                同步基準資料至雲端
              </button>
            </div>

            {(statusMsg || errorMsg) && (
              <div className="px-4 sm:px-6 pt-3">
                {statusMsg && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{statusMsg}</span>
                  </div>
                )}
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-[#EB0A1E]/10 border border-[#EB0A1E]/30 text-xs text-[#EB0A1E]">
                    {errorMsg}
                  </div>
                )}
              </div>
            )}

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {/* TAB 0: OFFICIAL SYNC & VERIFICATION QUEUE */}
              {activeTab === 'sync' && (
                <div className="space-y-6 max-w-5xl">
                  {/* Model Year & Generation Update Reminders */}
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          車款年式與世代更新提醒 ({staleOrPendingVehicles.length} 款需留意)
                        </h3>
                      </div>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        自動偵測「待原廠確認」欄位、待審核車型或逾 30 天未查核車款（0 AI 消耗）
                      </span>
                    </div>

                    {staleOrPendingVehicles.length === 0 ? (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        所有 {vehicles.length} 款展示車型的年式、出廠年份與世代均已標註完畢，且皆於 30 天內完成核對。
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                        {staleOrPendingVehicles.map(({ vehicle: v, reasons }) => (
                          <div
                            key={v.id}
                            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141619] p-3 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                TOYOTA {v.name} · <span className="text-zinc-500 font-normal">{v.modelYear}</span>
                              </p>
                              <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-snug">
                                {reasons.join('；')}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('vehicles');
                                  openVehicleEditor(v);
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium hover:border-[#EB0A1E]"
                              >
                                編輯確認
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleTriggerSingleSync(v)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#EB0A1E] text-white text-[11px] font-semibold disabled:opacity-50"
                              >
                                官網查核
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Manual single vehicle sync + periodic scheduler controls */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Single Model Immediate Gemini Sync */}
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-5 space-y-3.5">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-[#EB0A1E]" />
                        <h3 className="text-sm font-bold">單一車款立即查核台灣官網</h3>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        透過 Gemini 搭配 Google Search 即時核對 toyota.com.tw 最新年式、出廠年份、尺碼、保固與建議售價。結果只會存入待審草稿佇列，不會未經核對就自動發布。
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <select
                          value={syncTargetId}
                          onChange={(e) => setSyncTargetId(e.target.value)}
                          className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-medium"
                        >
                          {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                              TOYOTA {v.name} ({v.modelYear})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const target = vehicles.find((v) => v.id === syncTargetId);
                            if (target) handleTriggerSingleSync(target);
                          }}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EB0A1E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                          <span>Gemini 立即查核</span>
                        </button>
                      </div>
                    </div>

                    {/* Periodic Audit Scheduler */}
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-5 space-y-3.5">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#EB0A1E]" />
                        <h3 className="text-sm font-bold">定期官方網站巡檢機制</h3>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        狀態：{syncSchedule.lastRunStatus}
                        {syncSchedule.lastRunAt ? `（最近執行：${syncSchedule.lastRunAt.slice(0, 16).replace('T', ' ')}）` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={scheduleEnabled}
                            onChange={(e) => setScheduleEnabled(e.target.checked)}
                            className="accent-[#EB0A1E]"
                          />
                          <span>啟用背景定期巡檢</span>
                        </label>
                        <select
                          value={scheduleCadence}
                          onChange={(e) => setScheduleCadence(e.target.value as SyncScheduleConfig['cadence'])}
                          className="min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                        >
                          <option value="manual_only">僅手動執行</option>
                          <option value="daily">每日巡檢一次</option>
                          <option value="weekly">每週巡檢一次</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await updateSyncSchedule(scheduleEnabled, scheduleCadence);
                              notify('已儲存定期官網巡檢排程設定。');
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : '儲存排程失敗');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="min-h-[36px] px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          儲存排程
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await runScheduledAudit();
                              notify('已完成全車系台灣官網巡檢摘要，請檢視下方結果與待審草稿。');
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : '巡檢執行失敗');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
                        >
                          立即全車系巡檢
                        </button>
                      </div>
                    </div>
                  </div>

                  {lastAuditSummary && (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50 dark:bg-[#0B0C0E] space-y-2">
                      <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        最近一次官方全車系巡檢報告（僅供顧問審閱，未自動異動前台）
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                        {lastAuditSummary}
                      </p>
                      {lastAuditSources.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {lastAuditSources.map((s) => (
                            <a
                              key={s.url}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#EB0A1E] underline"
                            >
                              <span>{s.title}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pending Review Drafts Queue */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        待核對與審核草稿佇列 ({pendingDrafts.length} 筆待確認)
                      </h3>
                      <span className="text-xs text-zinc-500">
                        未經管理員點擊核可發布前，不會自動公開至前台頁面
                      </span>
                    </div>

                    {syncDrafts.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-8 text-center text-xs text-zinc-500">
                        目前尚無待審核草稿。可點擊上方「Gemini 立即查核」或至「PDF 型錄」上傳原廠型錄產生核對草稿。
                      </div>
                    ) : (
                      syncDrafts.map((draft) => (
                        <div
                          key={draft.id}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`font-semibold ${
                                    draft.status === 'pending_review'
                                      ? 'text-amber-500'
                                      : draft.status === 'approved'
                                        ? 'text-emerald-500'
                                        : 'text-zinc-400'
                                  }`}
                                >
                                  {draft.status === 'pending_review'
                                    ? '待管理員核對'
                                    : draft.status === 'approved'
                                      ? '已核對並發布'
                                      : '已捨棄'}
                                </span>
                                <span className="text-zinc-400">·</span>
                                <span className="text-zinc-500">
                                  {draft.sourceType === 'official_pdf' ? '官方 PDF 型錄擷取' : 'Google Search 官網查核'}
                                </span>
                                <span className="text-zinc-400">·</span>
                                <span className="text-zinc-500 font-mono-nums">{draft.fetchedAt}</span>
                              </div>
                              <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                                TOYOTA {draft.vehicleName}
                              </h4>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {draft.status === 'pending_review' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await approveAndPublishDraft(draft);
                                      notify(`已核對並正式發布「${draft.vehicleName}」更新內容！`);
                                    } catch (err) {
                                      setErrorMsg(err instanceof Error ? err.message : '發布草稿失敗');
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#EB0A1E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>確認核對無誤並發布至前台</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => discardDraft(draft.id)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 hover:text-[#EB0A1E]"
                              >
                                刪除草稿
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-white dark:bg-[#141619] rounded-lg p-3 border border-zinc-200 dark:border-zinc-800">
                            <div>
                              <span className="text-zinc-500 block">年式 / 世代</span>
                              <span className="font-semibold">{draft.modelYear} · {draft.generation}</span>
                            </div>
                            <div>
                              <span className="text-zinc-500 block">出廠年份</span>
                              <span className="font-semibold">{draft.manufactureYear}</span>
                            </div>
                            <div>
                              <span className="text-zinc-500 block">起價 / 等級數</span>
                              <span className="font-mono-nums font-semibold">
                                {draft.startingPrice > 0 ? `NT$ ${draft.startingPrice.toLocaleString('zh-TW')}` : '待原廠確認'} · {draft.trims.length} 等級
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-500 block">車身尺碼</span>
                              <span className="font-mono-nums">{draft.dimensions}</span>
                            </div>
                            <div className="sm:col-span-2 lg:col-span-4">
                              <span className="text-zinc-500 block">原廠保固與安全摘要</span>
                              <span>{draft.warranty}｜{draft.safetySummary}</span>
                            </div>
                          </div>

                          {draft.photoChecklist.length > 0 && (
                            <div className="text-xs text-zinc-600 dark:text-zinc-400">
                              <p className="font-semibold text-zinc-800 dark:text-zinc-200 mb-1">圖片防錯核對清單：</p>
                              <ul className="list-disc pl-5 space-y-0.5">
                                {draft.photoChecklist.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                            備註：{draft.notes}
                          </p>

                          {(draft.sourceUrl || draft.groundingUrls.length > 0) && (
                            <div className="flex flex-wrap gap-2 text-[11px]">
                              {draft.sourceUrl && (
                                <a
                                  href={draft.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#EB0A1E] underline"
                                >
                                  <span>{draft.sourceLabel}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {draft.groundingUrls.slice(0, 4).map((u) => (
                                <a
                                  key={u}
                                  href={u}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-zinc-500 hover:text-[#EB0A1E] underline max-w-xs truncate"
                                >
                                  <span className="truncate">{u}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB: CONSULTANT PROFILE & PORTRAIT */}
              {activeTab === 'profile' && (
                <form onSubmit={handleSaveProfile} className="space-y-6 max-w-4xl">
                  <div>
                    <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                      顧問個人形象照、專業經歷與聯絡設定
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      更新後將同步套用至網站首頁 Hero 區塊、頁尾及預約試乘顧問介紹區。
                    </p>
                  </div>

                  {/* Portrait upload + preview */}
                  <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center gap-5 bg-zinc-50 dark:bg-[#0B0C0E]">
                    <img
                      src={profileForm.portraitUrl}
                      alt={profileForm.advisorName}
                      className="w-24 h-28 rounded-xl object-cover object-top bg-zinc-900 border border-zinc-300 dark:border-zinc-700 shrink-0"
                    />
                    <div className="flex-1 w-full min-w-0 space-y-2.5">
                      <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">
                        個人形象照圖片網址（或直接上傳 JPG/PNG/WebP）
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={profileForm.portraitUrl}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, portraitUrl: e.target.value })
                          }
                          className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                        />
                        <label className="min-h-[40px] px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          <span>上傳個人形象照</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handlePortraitUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">顧問姓名</label>
                      <input
                        required
                        value={profileForm.advisorName}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, advisorName: e.target.value })
                        }
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">英文名稱</label>
                      <input
                        value={profileForm.advisorEnglish}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, advisorEnglish: e.target.value })
                        }
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">服務營業所</label>
                      <input
                        value={profileForm.branch}
                        onChange={(e) => setProfileForm({ ...profileForm, branch: e.target.value })}
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">聯絡電話</label>
                      <input
                        value={profileForm.phone}
                        onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">LINE ID</label>
                      <input
                        value={profileForm.lineId}
                        onChange={(e) => setProfileForm({ ...profileForm, lineId: e.target.value })}
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">LINE 加好友連結</label>
                      <input
                        value={profileForm.lineUrl}
                        onChange={(e) => setProfileForm({ ...profileForm, lineUrl: e.target.value })}
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-mono-nums"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs text-zinc-500">Facebook Messenger 連結</label>
                      <input
                        value={profileForm.messengerUrl}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, messengerUrl: e.target.value })
                        }
                        className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-mono-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500">個人定位主標題</label>
                      <input
                        value={profileForm.bioHeadline}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, bioHeadline: e.target.value })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500">專業經歷概述</label>
                      <textarea
                        rows={3}
                        value={profileForm.bioSummary}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, bioSummary: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
                      職涯經歷卡片 ({profileForm.careerHistory.length})
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {profileForm.careerHistory.map((step, idx) => (
                        <div
                          key={idx}
                          className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] space-y-2"
                        >
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              placeholder="職稱"
                              value={step.role}
                              onChange={(e) => {
                                const next = [...profileForm.careerHistory];
                                next[idx] = { ...step, role: e.target.value };
                                setProfileForm({ ...profileForm, careerHistory: next });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-semibold"
                            />
                            <input
                              placeholder="時期/定位"
                              value={step.period}
                              onChange={(e) => {
                                const next = [...profileForm.careerHistory];
                                next[idx] = { ...step, period: e.target.value };
                                setProfileForm({ ...profileForm, careerHistory: next });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                            />
                          </div>
                          <textarea
                            rows={2}
                            placeholder="經歷說明"
                            value={step.summary}
                            onChange={(e) => {
                              const next = [...profileForm.careerHistory];
                              next[idx] = { ...step, summary: e.target.value };
                              setProfileForm({ ...profileForm, careerHistory: next });
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#EB0A1E] text-white text-sm font-semibold"
                  >
                    {busy ? '儲存中...' : '儲存顧問形象與聯絡資訊'}
                  </button>
                </form>
              )}

              {/* TAB 1: VEHICLES */}
              {activeTab === 'vehicles' && (
                <div className="space-y-5">
                  {editingVehicle ? (
                    <form onSubmit={handleSaveVehicle} className="space-y-5 max-w-4xl">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                          編輯車款：{editingVehicle.name || '新增車型'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingVehicle(null)}
                          className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                        >
                          返回列表
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1 min-w-0">
                          <label className="text-xs text-zinc-500">車款名稱 *</label>
                          <input
                            required
                            value={editingVehicle.name}
                            onChange={(e) =>
                              setEditingVehicle({ ...editingVehicle, name: e.target.value })
                            }
                            className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                          />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <label className="text-xs text-zinc-500">車身分類</label>
                          <select
                            value={editingVehicle.category}
                            onChange={(e) =>
                              setEditingVehicle({
                                ...editingVehicle,
                                category: e.target.value as VehicleCategory,
                              })
                            }
                            className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                          >
                            <option value="SUV">SUV</option>
                            <option value="Sedan">Sedan</option>
                            <option value="MPV">MPV</option>
                            <option value="EV">EV / PHEV</option>
                            <option value="GR">GR</option>
                            <option value="Commercial">Commercial</option>
                          </select>
                        </div>
                        <div className="space-y-1 min-w-0">
                          <label className="text-xs text-zinc-500">動力型式</label>
                          <input
                            value={editingVehicle.powertrain}
                            onChange={(e) =>
                              setEditingVehicle({ ...editingVehicle, powertrain: e.target.value })
                            }
                            className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs text-zinc-500">一句話副標題</label>
                        <input
                          value={editingVehicle.subtitle}
                          onChange={(e) =>
                            setEditingVehicle({ ...editingVehicle, subtitle: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1 min-w-0">
                          <label className="text-xs text-zinc-500">建議起價 (0 = 待顧問更新)</label>
                          <input
                            type="number"
                            min={0}
                            value={editingVehicle.startingPrice}
                            onChange={(e) => {
                              const p = Math.max(0, Number(e.target.value) || 0);
                              setEditingVehicle({
                                ...editingVehicle,
                                startingPrice: p,
                                priceStatus: p > 0 ? 'official' : 'pending_update',
                              });
                            }}
                            className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums"
                          />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <label className="text-xs text-zinc-500">庫存 / 交期狀態</label>
                          <select
                            value={editingVehicle.inventoryStatus}
                            onChange={(e) =>
                              setEditingVehicle({
                                ...editingVehicle,
                                inventoryStatus: e.target.value as Vehicle['inventoryStatus'],
                              })
                            }
                            className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                          >
                            <option value="現車可交">現車可交</option>
                            <option value="接單引進">接單引進</option>
                            <option value="交期請洽顧問">交期請洽顧問</option>
                            <option value="暫停接單">暫停接單</option>
                          </select>
                        </div>
                        <div className="space-y-1 min-w-0">
                          <label className="text-xs text-zinc-500">排序順序</label>
                          <input
                            type="number"
                            min={0}
                            value={editingVehicle.sortOrder}
                            onChange={(e) =>
                              setEditingVehicle({
                                ...editingVehicle,
                                sortOrder: Math.trunc(Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums"
                          />
                        </div>
                      </div>

                      {/* Official Metadata: Model Year vs Manufacture Year, Generation, Dimensions, Warranty */}
                      <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] space-y-3">
                        <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                          原廠核對資訊（年式與出廠年份須分開標示；未確認請填「待原廠確認」）
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">年式 (Model Year) *</label>
                            <input
                              value={editingVehicle.modelYear}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, modelYear: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">出廠年份（獨立標示）*</label>
                            <input
                              value={editingVehicle.manufactureYear}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, manufactureYear: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">車型世代</label>
                            <input
                              value={editingVehicle.generation}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, generation: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">車身尺碼（長×寬×高／軸距）</label>
                            <input
                              value={editingVehicle.dimensions}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, dimensions: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">台灣原廠保固條款</label>
                            <input
                              value={editingVehicle.warranty}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, warranty: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">官方來源名稱</label>
                            <input
                              value={editingVehicle.officialSourceLabel}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, officialSourceLabel: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">台灣原廠官網 URL</label>
                            <input
                              value={editingVehicle.officialSourceUrl}
                              onChange={(e) =>
                                setEditingVehicle({ ...editingVehicle, officialSourceUrl: e.target.value })
                              }
                              className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-zinc-500">最後核對日期 & 狀態</label>
                            <div className="flex gap-2">
                              <input
                                type="date"
                                value={editingVehicle.lastVerifiedAt}
                                onChange={(e) =>
                                  setEditingVehicle({ ...editingVehicle, lastVerifiedAt: e.target.value })
                                }
                                className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                              />
                              <select
                                value={editingVehicle.verificationStatus}
                                onChange={(e) =>
                                  setEditingVehicle({
                                    ...editingVehicle,
                                    verificationStatus: e.target.value as Vehicle['verificationStatus'],
                                  })
                                }
                                className="min-h-[38px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                              >
                                <option value="verified">已核對</option>
                                <option value="pending_review">待審核</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-xs text-zinc-500">優惠與配額備註</label>
                          <textarea
                            rows={2}
                            value={editingVehicle.promoNote}
                            onChange={(e) =>
                              setEditingVehicle({ ...editingVehicle, promoNote: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs text-zinc-500">車主口碑 / 市場評價摘要</label>
                          <textarea
                            rows={2}
                            value={editingVehicle.ownerFeedbackSummary}
                            onChange={(e) =>
                              setEditingVehicle({
                                ...editingVehicle,
                                ownerFeedbackSummary: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                          />
                        </div>
                      </div>

                      {/* 5-Angle Official Photo Guardrail Manager */}
                      <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-4 bg-zinc-50 dark:bg-[#0B0C0E]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              5 視角專屬實車圖片管理（防錯機制：未核對時顯示「原廠圖片待更新」）
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              每張圖均綁定品牌、車系、年式、世代、等級與來源網址；請勿使用 AI 生成或海外規格圖。
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {ANGLE_META.map((m) => {
                              const currentAsset = editingVehicle.angleImages.find((a) => a.angle === m.angle);
                              return (
                                <button
                                  key={m.angle}
                                  type="button"
                                  onClick={() => setActiveEditAngle(m.angle)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                                    activeEditAngle === m.angle
                                      ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                                      : 'bg-white dark:bg-[#141619] border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                  }`}
                                >
                                  {m.shortLabel} {currentAsset?.verified && currentAsset.url ? '✓' : ''}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {(() => {
                          const angleMeta = ANGLE_META.find((m) => m.angle === activeEditAngle) || ANGLE_META[0];
                          const asset = editingVehicle.angleImages.find((a) => a.angle === activeEditAngle);
                          if (!asset) return null;
                          return (
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start bg-white dark:bg-[#141619] p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
                              <div className="md:col-span-5 aspect-video rounded-xl overflow-hidden bg-zinc-950">
                                <VehicleImageGuard
                                  asset={asset}
                                  vehicleName={editingVehicle.name || '新車型'}
                                  modelYear={editingVehicle.modelYear}
                                  generation={editingVehicle.generation}
                                  trimName={asset.trimName}
                                  angleLabel={angleMeta.label}
                                  officialSourceUrl={editingVehicle.officialSourceUrl}
                                  compact={true}
                                />
                              </div>
                              <div className="md:col-span-7 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    placeholder="綁定等級外觀（例：GR SPORT / Hybrid）"
                                    value={asset.trimName}
                                    onChange={(e) =>
                                      updateVehicleAngleAsset(activeEditAngle, { trimName: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                                  />
                                  <input
                                    placeholder="圖資授權來源標註"
                                    value={asset.sourceLabel}
                                    onChange={(e) =>
                                      updateVehicleAngleAsset(activeEditAngle, { sourceLabel: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                                  />
                                </div>
                                <input
                                  placeholder="授權實車圖片網址（或點擊下方上傳檔案）"
                                  value={asset.url}
                                  onChange={(e) =>
                                    updateVehicleAngleAsset(activeEditAngle, {
                                      url: e.target.value,
                                      verified: false,
                                    })
                                  }
                                  className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-mono-nums"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  <label className="min-h-[36px] px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer inline-flex items-center gap-1.5">
                                    <Upload className="w-3.5 h-3.5" />
                                    <span>上傳{angleMeta.shortLabel}照片</span>
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      onChange={(e) => handleAnglePhotoUpload(activeEditAngle, e)}
                                      className="hidden"
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleVerifyAngleUrl(activeEditAngle)}
                                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:border-[#EB0A1E]"
                                  >
                                    驗證外部圖片網址
                                  </button>
                                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer ml-auto">
                                    <input
                                      type="checkbox"
                                      checked={asset.verified}
                                      onChange={(e) =>
                                        updateVehicleAngleAsset(activeEditAngle, { verified: e.target.checked })
                                      }
                                      className="accent-[#EB0A1E]"
                                    />
                                    <span>已核對台灣正版實車</span>
                                  </label>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Colors */}
                      <div className="space-y-1">
                        <label className="text-xs text-zinc-500">車色清單（請用頓號或逗號分隔）</label>
                        <input
                          value={colorsText}
                          onChange={(e) => setColorsText(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        />
                      </div>

                      {/* Trims */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            車型等級編制與詳細規格 ({editingVehicle.trims.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const newTrim: VehicleTrim = {
                                name: '新等級',
                                powertrain: editingVehicle.powertrain,
                                price: 0,
                                engineSpec: '',
                                horsepower: '',
                                fuelEconomy: '',
                                safetyFeatures: 'Toyota Safety Sense',
                                highlights: '',
                              };
                              setEditingVehicle({
                                ...editingVehicle,
                                trims: [...editingVehicle.trims, newTrim],
                              });
                            }}
                            className="text-xs text-[#EB0A1E] font-medium flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>新增等級</span>
                          </button>
                        </div>
                        {editingVehicle.trims.map((tr, tIdx) => (
                          <div
                            key={tIdx}
                            className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2.5 bg-zinc-50/50 dark:bg-[#0B0C0E]/60"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <input
                                placeholder="等級名稱"
                                value={tr.name}
                                onChange={(e) => {
                                  const trims = [...editingVehicle.trims];
                                  trims[tIdx] = { ...tr, name: e.target.value };
                                  setEditingVehicle({ ...editingVehicle, trims });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-semibold"
                              />
                              <input
                                type="number"
                                placeholder="售價 (0=待確認)"
                                value={tr.price}
                                onChange={(e) => {
                                  const trims = [...editingVehicle.trims];
                                  trims[tIdx] = { ...tr, price: Number(e.target.value) || 0 };
                                  setEditingVehicle({ ...editingVehicle, trims });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                              />
                              <div className="flex gap-2">
                                <input
                                  placeholder="油耗 / 能耗"
                                  value={tr.fuelEconomy}
                                  onChange={(e) => {
                                    const trims = [...editingVehicle.trims];
                                    trims[tIdx] = { ...tr, fuelEconomy: e.target.value };
                                    setEditingVehicle({ ...editingVehicle, trims });
                                  }}
                                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const trims = editingVehicle.trims.filter((_, i) => i !== tIdx);
                                    setEditingVehicle({ ...editingVehicle, trims });
                                  }}
                                  className="text-xs text-zinc-400 hover:text-[#EB0A1E] px-2 shrink-0"
                                >
                                  刪
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <input
                                placeholder="引擎規格"
                                value={tr.engineSpec}
                                onChange={(e) => {
                                  const trims = [...editingVehicle.trims];
                                  trims[tIdx] = { ...tr, engineSpec: e.target.value };
                                  setEditingVehicle({ ...editingVehicle, trims });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                              />
                              <input
                                placeholder="最大馬力 / 扭力"
                                value={tr.horsepower}
                                onChange={(e) => {
                                  const trims = [...editingVehicle.trims];
                                  trims[tIdx] = { ...tr, horsepower: e.target.value };
                                  setEditingVehicle({ ...editingVehicle, trims });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                              />
                              <input
                                placeholder="主被動安全科技"
                                value={tr.safetyFeatures}
                                onChange={(e) => {
                                  const trims = [...editingVehicle.trims];
                                  trims[tIdx] = { ...tr, safetyFeatures: e.target.value };
                                  setEditingVehicle({ ...editingVehicle, trims });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Standard / Deluxe / Multimedia Packages Editor */}
                      <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
                          原車標配 / 精裝版 / 影音精裝版 方案設定（每行一項配備）
                        </span>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {/* Standard */}
                          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                            <p className="text-xs font-semibold text-[#EB0A1E]">方案 A｜原車標配</p>
                            <input
                              placeholder="方案標題"
                              value={editingVehicle.packages.standard.title}
                              onChange={(e) =>
                                setEditingVehicle({
                                  ...editingVehicle,
                                  packages: {
                                    ...editingVehicle.packages,
                                    standard: {
                                      ...editingVehicle.packages.standard,
                                      title: e.target.value,
                                    },
                                  },
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                            />
                            <textarea
                              rows={4}
                              placeholder="配備明細（換行分隔）"
                              value={pkgStandardItems}
                              onChange={(e) => setPkgStandardItems(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                            />
                          </div>

                          {/* Deluxe */}
                          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                            <p className="text-xs font-semibold text-[#EB0A1E]">方案 B｜精裝版</p>
                            <input
                              placeholder="方案標題"
                              value={editingVehicle.packages.deluxe.title}
                              onChange={(e) =>
                                setEditingVehicle({
                                  ...editingVehicle,
                                  packages: {
                                    ...editingVehicle.packages,
                                    deluxe: {
                                      ...editingVehicle.packages.deluxe,
                                      title: e.target.value,
                                    },
                                  },
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              placeholder="參考升級加價 (0=專案報價)"
                              value={editingVehicle.packages.deluxe.priceDelta}
                              onChange={(e) =>
                                setEditingVehicle({
                                  ...editingVehicle,
                                  packages: {
                                    ...editingVehicle.packages,
                                    deluxe: {
                                      ...editingVehicle.packages.deluxe,
                                      priceDelta: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  },
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-mono-nums"
                            />
                            <textarea
                              rows={3}
                              placeholder="精裝配備項目（換行分隔）"
                              value={pkgDeluxeItems}
                              onChange={(e) => setPkgDeluxeItems(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                            />
                          </div>

                          {/* Multimedia */}
                          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                            <p className="text-xs font-semibold text-[#EB0A1E]">方案 C｜影音精裝版</p>
                            <input
                              placeholder="方案標題"
                              value={editingVehicle.packages.multimedia.title}
                              onChange={(e) =>
                                setEditingVehicle({
                                  ...editingVehicle,
                                  packages: {
                                    ...editingVehicle.packages,
                                    multimedia: {
                                      ...editingVehicle.packages.multimedia,
                                      title: e.target.value,
                                    },
                                  },
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              placeholder="參考升級加價 (0=專案報價)"
                              value={editingVehicle.packages.multimedia.priceDelta}
                              onChange={(e) =>
                                setEditingVehicle({
                                  ...editingVehicle,
                                  packages: {
                                    ...editingVehicle.packages,
                                    multimedia: {
                                      ...editingVehicle.packages.multimedia,
                                      priceDelta: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  },
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs font-mono-nums"
                            />
                            <textarea
                              rows={3}
                              placeholder="影音精裝配備項目（換行分隔）"
                              value={pkgMultimediaItems}
                              onChange={(e) => setPkgMultimediaItems(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 pt-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingVehicle.isPublished}
                            onChange={(e) =>
                              setEditingVehicle({ ...editingVehicle, isPublished: e.target.checked })
                            }
                            className="accent-[#EB0A1E]"
                          />
                          <span>在前台公開展示此車款</span>
                        </label>
                      </div>

                      <div className="flex gap-3">
                        <button
                          type="submit"
                          disabled={busy}
                          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#EB0A1E] text-white text-sm font-semibold"
                        >
                          {busy ? '儲存中...' : '儲存車款資料'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingVehicle(null)}
                          className="min-h-[44px] px-5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm"
                        >
                          取消
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      {/* Photo Completeness Checker + One-Click Firestore Sync + Mode Switch */}
                      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-4 sm:p-5 space-y-4">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                              圖片完整度檢查與雲端資料同步
                            </h3>
                            <p className="text-xs text-zinc-600 dark:text-zinc-400">
                              已核對實車視角：
                              <strong className="font-mono-nums text-zinc-900 dark:text-zinc-100 ml-1">
                                {photoStats.totalVerifiedAngles} / {photoStats.totalRequiredAngles}
                              </strong>
                              （5 視角齊全車款：
                              <strong className="font-mono-nums text-emerald-600 dark:text-emerald-400">
                                {photoStats.completeVehiclesCount} / {vehicles.length}
                              </strong>
                              ）
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveTab('pdf-import')}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <FolderUp className="w-3.5 h-3.5" />
                              <span>前往 PDF 批次擷取圖片</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await seedBaselineToFirestore();
                                  notify(`已一鍵同步全車系 ${vehicles.length} 款基準資料至 Firestore！`);
                                } catch (err) {
                                  setErrorMsg(err instanceof Error ? err.message : '同步失敗');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold hover:border-[#EB0A1E] inline-flex items-center gap-1.5"
                            >
                              <Database className="w-3.5 h-3.5 text-[#EB0A1E]" />
                              <span>一鍵同步全車系至 Firestore</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openVehicleEditor()}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EB0A1E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>新增車款</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                          <div className="inline-flex rounded-xl bg-zinc-200/70 dark:bg-zinc-800 p-1 text-xs">
                            <button
                              type="button"
                              onClick={() => setVehiclesViewMode('cards')}
                              className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold transition-colors ${
                                vehiclesViewMode === 'cards'
                                  ? 'bg-white dark:bg-[#141619] text-zinc-900 dark:text-white shadow-sm'
                                  : 'text-zinc-600 dark:text-zinc-400'
                              }`}
                            >
                              車款與 5 視角卡片
                            </button>
                            <button
                              type="button"
                              onClick={() => setVehiclesViewMode('inventory')}
                              className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold transition-colors inline-flex items-center gap-1.5 ${
                                vehiclesViewMode === 'inventory'
                                  ? 'bg-white dark:bg-[#141619] text-[#EB0A1E] shadow-sm'
                                  : 'text-zinc-600 dark:text-zinc-400'
                              }`}
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>每月促銷與現車庫存快編</span>
                            </button>
                          </div>

                          {vehiclesViewMode === 'cards' && (
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={onlyIncompletePhotos}
                                onChange={(e) => setOnlyIncompletePhotos(e.target.checked)}
                                className="accent-[#EB0A1E]"
                              />
                              <span>僅顯示缺圖車款 ({vehicles.length - photoStats.completeVehiclesCount} 款)</span>
                            </label>
                          )}
                        </div>
                      </div>

                      {vehiclesViewMode === 'inventory' ? (
                        <div className="space-y-3">
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            快速編輯各車款當月專案優惠、起售價與現車交期（支援 iPhone / iPad 單手點擊更新並立即同步 Firestore）。
                          </p>
                          <div className="space-y-3">
                            {vehicles.map((v) => {
                              const draft = quickEditDrafts[v.id] || {
                                inventoryStatus: v.inventoryStatus,
                                startingPrice: v.startingPrice,
                                promoNote: v.promoNote,
                              };
                              const isDirty =
                                draft.inventoryStatus !== v.inventoryStatus ||
                                draft.startingPrice !== v.startingPrice ||
                                draft.promoNote !== v.promoNote;

                              return (
                                <div
                                  key={v.id}
                                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                                >
                                  <div className="lg:col-span-3 min-w-0">
                                    <p className="text-[11px] text-zinc-500">
                                      {v.category} · {v.modelYear}
                                    </p>
                                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                      {v.name}
                                    </h4>
                                  </div>
                                  <div className="lg:col-span-2 min-w-0">
                                    <label className="text-[11px] text-zinc-500 block mb-1">庫存 / 交期</label>
                                    <select
                                      value={draft.inventoryStatus}
                                      onChange={(e) =>
                                        setQuickEditDrafts((prev) => ({
                                          ...prev,
                                          [v.id]: {
                                            ...draft,
                                            inventoryStatus: e.target.value as Vehicle['inventoryStatus'],
                                          },
                                        }))
                                      }
                                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                                    >
                                      <option value="現車可交">現車可交</option>
                                      <option value="接單引進">接單引進</option>
                                      <option value="交期請洽顧問">交期請洽顧問</option>
                                      <option value="暫停接單">暫停接單</option>
                                    </select>
                                  </div>
                                  <div className="lg:col-span-2 min-w-0">
                                    <label className="text-[11px] text-zinc-500 block mb-1">起價 (NT$)</label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={draft.startingPrice}
                                      onChange={(e) =>
                                        setQuickEditDrafts((prev) => ({
                                          ...prev,
                                          [v.id]: {
                                            ...draft,
                                            startingPrice: Math.max(0, Number(e.target.value) || 0),
                                          },
                                        }))
                                      }
                                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                                    />
                                  </div>
                                  <div className="lg:col-span-3 min-w-0">
                                    <label className="text-[11px] text-zinc-500 block mb-1">當月促銷 / 交車專案</label>
                                    <input
                                      value={draft.promoNote}
                                      onChange={(e) =>
                                        setQuickEditDrafts((prev) => ({
                                          ...prev,
                                          [v.id]: {
                                            ...draft,
                                            promoNote: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="例如：本月入主贈精裝配件／0利率專案"
                                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                                    />
                                  </div>
                                  <div className="lg:col-span-2 flex justify-end">
                                    <button
                                      type="button"
                                      disabled={savingQuickId === v.id}
                                      onClick={async () => {
                                        setSavingQuickId(v.id);
                                        setErrorMsg(null);
                                        try {
                                          await saveVehicle({
                                            ...v,
                                            inventoryStatus: draft.inventoryStatus,
                                            startingPrice: draft.startingPrice,
                                            priceStatus: draft.startingPrice > 0 ? 'official' : 'pending_update',
                                            promoNote: draft.promoNote,
                                            lastUpdatedAt: todayStr(),
                                          });
                                          notify(`已即時更新「${v.name}」庫存與促銷方案。`);
                                        } catch (err) {
                                          setErrorMsg(err instanceof Error ? err.message : '儲存失敗');
                                        } finally {
                                          setSavingQuickId(null);
                                        }
                                      }}
                                      className={`w-full lg:w-auto min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                                        isDirty
                                          ? 'bg-[#EB0A1E] text-white hover:bg-[#c80819]'
                                          : 'bg-white dark:bg-[#141619] border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                      }`}
                                    >
                                      {savingQuickId === v.id ? '儲存中...' : '儲存此車型'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {(onlyIncompletePhotos
                            ? vehicles.filter(
                                (v) => (v.angleImages || []).filter((a) => a.verified && a.url).length < 5
                              )
                            : vehicles
                          ).map((v) => {
                            const frontAsset = v.angleImages?.find((a) => a.angle === 'front');
                            const verifiedCount = (v.angleImages || []).filter((a) => a.verified && a.url).length;
                            const missingAngleLabels = ANGLE_META.filter((m) => {
                              const found = (v.angleImages || []).find((a) => a.angle === m.angle);
                              return !(found?.verified && found?.url);
                            }).map((m) => m.shortLabel);

                            return (
                              <div
                                key={v.id}
                                className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col justify-between gap-3 bg-zinc-50 dark:bg-[#0B0C0E]"
                              >
                                <div className="flex items-start justify-between gap-2.5">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[11px] text-zinc-500 truncate">
                                      {v.category} · {v.modelYear} · 圖資 {verifiedCount}/5
                                    </p>
                                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                      {v.name}
                                    </h4>
                                    <p className="text-xs font-mono-nums text-zinc-600 dark:text-zinc-400 mt-1">
                                      {v.startingPrice > 0
                                        ? `NT$ ${v.startingPrice.toLocaleString('zh-TW')} 起`
                                        : '待原廠確認'}
                                    </p>
                                    {missingAngleLabels.length > 0 ? (
                                      <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 truncate">
                                        缺：{missingAngleLabels.join('、')}
                                      </p>
                                    ) : (
                                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
                                        5 視角已齊全 ✓
                                      </p>
                                    )}
                                  </div>
                                  <div className="w-20 h-14 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                                    <VehicleImageGuard
                                      asset={frontAsset}
                                      fallbackUrl={v.imageUrl}
                                      fallbackVerified={v.hasCustomPhoto}
                                      vehicleName={v.name}
                                      modelYear={v.modelYear}
                                      generation={v.generation}
                                      angleLabel="車頭"
                                      compact={true}
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                                  <button
                                    type="button"
                                    onClick={() => openVehicleEditor(v)}
                                    className="text-xs font-semibold text-[#EB0A1E] hover:underline"
                                  >
                                    編輯規配 / 5 視角圖片
                                  </button>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleTriggerSingleSync(v)}
                                      className="text-[11px] text-zinc-600 dark:text-zinc-300 hover:text-[#EB0A1E] inline-flex items-center gap-1"
                                      title="使用 Gemini 立即查核此車款台灣官網"
                                    >
                                      <RefreshCw className="w-3 h-3" />
                                      <span>查核官網</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteVehicle(v.id)}
                                      className="text-xs text-zinc-400 hover:text-[#EB0A1E]"
                                      aria-label={`刪除 ${v.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* TAB: ZERO-AI BATCH PDF PHOTO & SPEC IMPORTER */}
              {activeTab === 'pdf-import' && (
                <PdfBatchImporter
                  onNotify={notify}
                  onError={(msg) => setErrorMsg(msg || null)}
                />
              )}

              {/* TAB 2: ACCESSORIES */}
              {activeTab === 'accessories' && (
                <div className="space-y-5">
                  {editingAcc ? (
                    <form onSubmit={handleSaveAcc} className="space-y-4 max-w-2xl">
                      <h3 className="text-base font-bold">編輯配件項目</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input
                          required
                          placeholder="配件名稱"
                          value={editingAcc.name}
                          onChange={(e) => setEditingAcc({ ...editingAcc, name: e.target.value })}
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        />
                        <select
                          value={editingAcc.category}
                          onChange={(e) =>
                            setEditingAcc({
                              ...editingAcc,
                              category: e.target.value as Accessory['category'],
                            })
                          }
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        >
                          <option value="安全科技">安全科技</option>
                          <option value="影音導航">影音導航</option>
                          <option value="內裝防護">內裝防護</option>
                          <option value="外觀空力">外觀空力</option>
                          <option value="充電與便利">充電與便利</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          placeholder="價格 (0 = 依車型報價)"
                          value={editingAcc.price}
                          onChange={(e) =>
                            setEditingAcc({ ...editingAcc, price: Number(e.target.value) || 0 })
                          }
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm font-mono-nums"
                        />
                        <select
                          value={editingAcc.packageTier}
                          onChange={(e) =>
                            setEditingAcc({
                              ...editingAcc,
                              packageTier: e.target.value as Accessory['packageTier'],
                            })
                          }
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        >
                          <option value="精裝版">精裝版</option>
                          <option value="影音精裝版">影音精裝版</option>
                          <option value="單選配件">單選配件</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        placeholder="配件說明"
                        value={editingAcc.description}
                        onChange={(e) =>
                          setEditingAcc({ ...editingAcc, description: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                      <input
                        placeholder="適用車款（用頓號分隔）"
                        value={accModelsText}
                        onChange={(e) => setAccModelsText(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                        <input
                          placeholder="圖片網址"
                          value={editingAcc.imageUrl}
                          onChange={(e) =>
                            setEditingAcc({ ...editingAcc, imageUrl: e.target.value })
                          }
                          className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-xs"
                        />
                        <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          <span>上傳圖片</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleAccPhotoUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <div className="flex gap-3">
                        <button
                          type="submit"
                          disabled={busy}
                          className="min-h-[42px] px-5 py-2 rounded-xl bg-[#EB0A1E] text-white text-sm font-semibold"
                        >
                          儲存配件
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAcc(null)}
                          className="min-h-[42px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm"
                        >
                          取消
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => openAccEditor()}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#EB0A1E] text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>新增配件</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {accessories.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 flex items-center justify-between gap-4 bg-zinc-50 dark:bg-[#0B0C0E]"
                          >
                            <div className="min-w-0">
                              <p className="text-xs text-zinc-500">
                                {a.category} · {a.packageTier}
                              </p>
                              <h4 className="text-sm font-bold truncate">{a.name}</h4>
                              <p className="text-xs font-mono-nums text-zinc-500 mt-0.5">
                                {a.price > 0 ? `NT$ ${a.price.toLocaleString('zh-TW')}` : '依車型報價'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openAccEditor(a)}
                                className="text-xs text-[#EB0A1E] font-medium"
                              >
                                編輯
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteAccessory(a.id)}
                                className="text-zinc-400 hover:text-[#EB0A1E]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: PDF CATALOGS */}
              {activeTab === 'catalogs' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={handleUploadCatalog}
                    className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 bg-zinc-50 dark:bg-[#0B0C0E]"
                  >
                    <h3 className="text-sm font-bold">上傳新 PDF 電子型錄</h3>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500">型錄標題 *</label>
                      <input
                        required
                        value={catTitle}
                        onChange={(e) => setCatTitle(e.target.value)}
                        placeholder="例如：2026 RAV4 台灣原廠電子型錄"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs text-zinc-500">對應車款</label>
                        <select
                          value={catVehicleId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setCatVehicleId(id);
                            if (id === 'all') {
                              setCatVehicleName('全車系');
                            } else {
                              const found = vehicles.find((v) => v.id === id);
                              if (found) setCatVehicleName(found.name);
                            }
                          }}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-sm"
                        >
                          <option value="all">全車系</option>
                          {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-zinc-500">型錄對應年式</label>
                        <input
                          value={catModelYear}
                          onChange={(e) => setCatModelYear(e.target.value)}
                          placeholder="例如：2026 年式"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-sm"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500">PDF 檔案（最大 15MB）*</label>
                      <input
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => setCatFile(e.target.files?.[0] || null)}
                        className="w-full text-xs text-zinc-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500">手動摘要（留白可由 Gemini 自動擷取）</label>
                      <textarea
                        rows={3}
                        value={catSummary}
                        onChange={(e) => setCatSummary(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs"
                      />
                    </div>
                    <div className="space-y-2 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={extractPdfWithAi}
                          onChange={(e) => setExtractPdfWithAi(e.target.checked)}
                          className="accent-[#EB0A1E]"
                        />
                        <span>使用 Gemini AI 擷取 PDF 規格、圖片清單並送入「待審核草稿佇列」（不自動覆寫前台車價）</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={catVerified}
                          onChange={(e) => setCatVerified(e.target.checked)}
                          className="accent-[#EB0A1E]"
                        />
                        <span>標記為已核對台灣原廠型錄</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alsoAddToKb}
                          onChange={(e) => setAlsoAddToKb(e.target.checked)}
                          className="accent-[#EB0A1E]"
                        />
                        <span>同步寫入 AI 專屬知識庫</span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[42px] rounded-xl bg-[#EB0A1E] text-white text-sm font-semibold"
                    >
                      {busy ? '上傳與解析中...' : '上傳並發佈 PDF 型錄'}
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-3">
                    {catalogs.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 flex items-start justify-between gap-4 bg-zinc-50 dark:bg-[#0B0C0E]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-zinc-500">
                            {c.vehicleName} · {c.modelYear} · {c.fileSizeLabel} ·{' '}
                            {c.verificationStatus === 'pending_review' ? '待覆核' : '已核對'}
                          </p>
                          <h4 className="text-sm font-bold">{c.title}</h4>
                          <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{c.summaryText}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteCatalog(c.id)}
                          className="text-zinc-400 hover:text-[#EB0A1E] shrink-0"
                          aria-label="刪除型錄"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: KNOWLEDGE BASE */}
              {activeTab === 'knowledge' && (
                <div className="space-y-4">
                  {editingKb ? (
                    <form onSubmit={handleSaveKb} className="space-y-4 max-w-3xl">
                      <h3 className="text-base font-bold">編輯 AI 知識庫條目</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input
                          required
                          placeholder="知識條目標題"
                          value={editingKb.title}
                          onChange={(e) => setEditingKb({ ...editingKb, title: e.target.value })}
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        />
                        <select
                          value={editingKb.category}
                          onChange={(e) =>
                            setEditingKb({
                              ...editingKb,
                              category: e.target.value as KnowledgeDoc['category'],
                            })
                          }
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        >
                          <option value="台灣原廠規配">台灣原廠規配</option>
                          <option value="促銷與交期">促銷與交期</option>
                          <option value="跨品牌比較實務">跨品牌比較實務</option>
                          <option value="保養與養車成本">保養與養車成本</option>
                          <option value="型錄摘要">型錄摘要</option>
                        </select>
                      </div>
                      <textarea
                        required
                        rows={6}
                        placeholder="知識內容（AI 顧問回答時將優先檢索此段資訊）"
                        value={editingKb.content}
                        onChange={(e) => setEditingKb({ ...editingKb, content: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input
                          placeholder="資料來源名稱"
                          value={editingKb.sourceLabel}
                          onChange={(e) =>
                            setEditingKb({ ...editingKb, sourceLabel: e.target.value })
                          }
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        />
                        <input
                          placeholder="參考連結 URL"
                          value={editingKb.sourceUrl}
                          onChange={(e) =>
                            setEditingKb({ ...editingKb, sourceUrl: e.target.value })
                          }
                          className="min-w-0 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0C0E] text-sm"
                        />
                      </div>
                      <div className="flex gap-3">
                        <button
                          type="submit"
                          disabled={busy}
                          className="min-h-[42px] px-5 py-2 rounded-xl bg-[#EB0A1E] text-white text-sm font-semibold"
                        >
                          儲存知識條目
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKb(null)}
                          className="min-h-[42px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm"
                        >
                          取消
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => openKbEditor()}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#EB0A1E] text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>新增知識庫條目</span>
                        </button>
                      </div>
                      <div className="space-y-3">
                        {knowledgeDocs.map((k) => (
                          <div
                            key={k.id}
                            className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 flex items-start justify-between gap-4 bg-zinc-50 dark:bg-[#0B0C0E]"
                          >
                            <div className="space-y-1 min-w-0">
                              <p className="text-xs text-zinc-500">
                                {k.category} · {k.sourceLabel}
                              </p>
                              <h4 className="text-sm font-bold">{k.title}</h4>
                              <p className="text-xs text-zinc-500 line-clamp-2">{k.content}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openKbEditor(k)}
                                className="text-xs text-[#EB0A1E] font-medium"
                              >
                                編輯
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteKnowledgeDoc(k.id)}
                                className="text-zinc-400 hover:text-[#EB0A1E]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 5: LEADS */}
              {activeTab === 'leads' && (
                <div className="space-y-3">
                  {leads.length === 0 ? (
                    <p className="text-sm text-zinc-500 py-10 text-center">
                      目前尚無線上預約賞車或詢價紀錄。
                    </p>
                  ) : (
                    leads.map((lead) => (
                      <div
                        key={lead.id}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50 dark:bg-[#0B0C0E] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                            <span className="font-semibold text-[#EB0A1E]">{lead.inquiryType}</span>
                            <span>·</span>
                            <span>{lead.vehicleName}</span>
                            {lead.preferredDate && (
                              <>
                                <span>·</span>
                                <span className="font-mono-nums">期望：{lead.preferredDate}</span>
                              </>
                            )}
                          </div>
                          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                            {lead.customerName} — {lead.phone}
                            {lead.lineId ? ` (LINE: ${lead.lineId})` : ''}
                          </h4>
                          {lead.notes && (
                            <p className="text-xs text-zinc-600 dark:text-zinc-400">{lead.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={lead.status}
                            onChange={(e) =>
                              updateLeadStatus(
                                lead,
                                e.target.value as LeadSubmission['status'],
                                lead.notes
                              )
                            }
                            className="min-h-[38px] px-3 py-1 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-medium"
                          >
                            <option value="new">新進名單</option>
                            <option value="contacted">已聯繫</option>
                            <option value="completed">已完成</option>
                          </select>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: API USAGE, CACHE, QUOTA & DEPLOY READINESS */}
              {activeTab === 'api-logs' && (
                <div className="space-y-6 max-w-5xl">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                        Gemini API 成本控管、錯誤紀錄與正式發布狀態檢查
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        採 Firebase 資料庫優先、伺服器回應快取、每日額度上限與 HTTP 429 自動降級本地庫機制。
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={logsLoading || deployLoading}
                        onClick={() => void loadApiAndDeployPanels()}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#EB0A1E]"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${logsLoading || deployLoading ? 'animate-spin' : ''}`} />
                        <span>重新整理狀態</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const cleared = await clearApiCache();
                            await loadApiAndDeployPanels();
                            notify(`已清除 ${cleared} 筆伺服器 AI 回應快取。`);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : '清除快取失敗');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
                      >
                        清除回應快取
                      </button>
                    </div>
                  </div>

                  {/* Quota & Monthly Cost Protection + Manual Kill Switch */}
                  {apiLogsReport && (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-5 space-y-5">
                      {/* Kill-Switch & Alert Threshold Banner */}
                      <div
                        className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                          apiLogsReport.aiManualPaused
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-emerald-500/30 bg-emerald-500/5'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold">
                            <Power
                              className={`w-4 h-4 shrink-0 ${
                                apiLogsReport.aiManualPaused ? 'text-amber-500' : 'text-emerald-500'
                              }`}
                            />
                            <span className="text-zinc-900 dark:text-zinc-100">
                              付費／即時 AI 總開關：
                              {apiLogsReport.aiManualPaused
                                ? '已手動暫停（目前全面使用 0 成本本地與 Firestore 資料庫）'
                                : '正常運作中（每日鎖定上限 80 次 + 重複問題快取）'}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            開啟「手動停止」後，全站不會呼叫任何 Gemini 即時付費或連線 API，車款介紹、三車比較、貸款試算、LINE 詢價與已上傳 PDF 仍 100% 正常運作。
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const nextPaused = !apiLogsReport.aiManualPaused;
                              await updateAiControl(nextPaused, monthlyThresholdInput);
                              await loadApiAndDeployPanels();
                              notify(
                                nextPaused
                                  ? '已手動停止所有即時／付費 Gemini AI 呼叫，目前全面運行於零成本資料庫模式。'
                                  : '已恢復 Gemini AI 即時搜尋與跨品牌查詢功能。'
                              );
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : '切換 AI 開關失敗');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                            apiLogsReport.aiManualPaused
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-[#EB0A1E] hover:bg-[#c80819] text-white'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>
                            {apiLogsReport.aiManualPaused ? '恢復即時 AI 搜尋' : '手動停止付費 AI 呼叫'}
                          </span>
                        </button>
                      </div>

                      {apiLogsReport.monthlyGeminiCalls >= Math.round(apiLogsReport.monthlyAlertThreshold * 0.8) && (
                        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                          <BellRing className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">每月 API 用量費用警示通知</p>
                            <p className="mt-0.5">
                              本月累計即時 Gemini 呼叫已達 {apiLogsReport.monthlyGeminiCalls} 次（設定警示門檻為 {apiLogsReport.monthlyAlertThreshold} 次）。若希望避免超出免費配額或產生計費，可點擊上方按鈕立即切換為零成本純本地模式。
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Daily & Monthly Metrics Grid */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3.5">
                          <p className="text-[11px] text-zinc-500">今日即時呼叫 ({apiLogsReport.dailyDate})</p>
                          <p className="text-lg font-mono-nums font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                            {apiLogsReport.dailyGeminiCalls} / {apiLogsReport.dailyQuotaLimit}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3.5">
                          <p className="text-[11px] text-zinc-500">本月累計呼叫 ({apiLogsReport.monthlyDate})</p>
                          <p className="text-lg font-mono-nums font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                            {apiLogsReport.monthlyGeminiCalls} / {apiLogsReport.monthlyAlertThreshold}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3.5">
                          <p className="text-[11px] text-zinc-500">本月快取命中省下呼叫</p>
                          <p className="text-lg font-mono-nums font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                            {apiLogsReport.monthlyCacheHits} 次（今日 {apiLogsReport.cacheHitsToday}）
                          </p>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3.5">
                          <p className="text-[11px] text-zinc-500">今日／本月 429 降級紀錄</p>
                          <p className="text-lg font-mono-nums font-bold text-amber-500 mt-1">
                            {apiLogsReport.errorCountToday} / {apiLogsReport.monthlyErrorCount} 次
                          </p>
                        </div>
                      </div>

                      {/* Quota Progress Bar + Monthly Alert Threshold Form */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                        <div className="lg:col-span-7 space-y-1.5">
                          <div className="flex justify-between text-xs text-zinc-600 dark:text-zinc-400">
                            <span>每日 Gemini API 成本保護額度使用率 ({apiLogsReport.cacheEntries} 筆快取運作中)</span>
                            <span className="font-mono-nums">
                              {Math.min(
                                100,
                                Math.round(
                                  (apiLogsReport.dailyGeminiCalls /
                                    Math.max(1, apiLogsReport.dailyQuotaLimit)) *
                                    100
                                )
                              )}
                              %
                            </span>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                apiLogsReport.dailyGeminiCalls >= apiLogsReport.dailyQuotaLimit
                                  ? 'bg-[#EB0A1E]'
                                  : 'bg-emerald-500'
                              }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  (apiLogsReport.dailyGeminiCalls /
                                    Math.max(1, apiLogsReport.dailyQuotaLimit)) *
                                    100
                                )}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="lg:col-span-5 flex flex-wrap sm:flex-nowrap items-end gap-2">
                          <div className="flex-1 min-w-[140px] space-y-1">
                            <label className="text-[11px] text-zinc-500 block">每月提醒門檻 (10–50,000 次)</label>
                            <input
                              type="number"
                              min={10}
                              max={50000}
                              value={monthlyThresholdInput}
                              onChange={(e) => setMonthlyThresholdInput(Number(e.target.value) || 1500)}
                              className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141619] text-xs font-mono-nums"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await updateAiControl(apiLogsReport.aiManualPaused, monthlyThresholdInput);
                                await loadApiAndDeployPanels();
                                notify(`已儲存每月 API 費用提醒門檻為 ${monthlyThresholdInput} 次。`);
                              } catch (err) {
                                setErrorMsg(err instanceof Error ? err.message : '儲存門檻失敗');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold shrink-0"
                          >
                            儲存月門檻
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Production Deployment Readiness, Permanent Cloud Media & Mobile Direct Links */}
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <Server className="w-4 h-4 text-[#EB0A1E] shrink-0" />
                      <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        正式雲端上線狀態與永久媒體儲存檢查 (toyota-niel-ai)
                      </h4>
                    </div>

                    {deployLoading && !deployStatus ? (
                      <p className="text-xs text-zinc-500 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>正在即時探測 AI Studio 公開網址、Firebase 與永久儲存狀態...</span>
                      </p>
                    ) : deployStatus ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>API 金鑰隔離與安全保護</span>
                          </p>
                          <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                            金鑰伺服器隔離：{deployStatus.keyIsolatedOnServer ? '已隔離於 server.ts（前端零外洩）' : '未隔離'}
                            <br />
                            Gemini 金鑰狀態：{deployStatus.geminiConfigured ? '已注入執行環境' : '尚未設定（走本地庫）'}
                            <br />
                            管理員權限鎖定：僅限 <span className="font-mono-nums">bluescat86@gmail.com</span>（一般客戶完全免登入瀏覽）
                          </p>
                        </div>

                        <div className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                            <Cloud className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>永久雲端圖片／PDF 儲存與編譯檢查</span>
                          </p>
                          <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                            永久雲端儲存：{deployStatus.cloudMediaEnabled ? '已啟用 Firestore cloud_media + /api/media/:id（重啟不遺失）' : '未啟用'}
                            <br />
                            前端編譯 (dist/)：{deployStatus.distBuilt ? '已就緒，由 server.ts 提供前後端與動態 OG 預覽圖' : '尚未編譯'}
                          </p>
                        </div>

                        {/* Dual URL Probe Results */}
                        <div className="md:col-span-2 rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-zinc-800 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                  <Globe className="w-3.5 h-3.5 text-[#EB0A1E]" />
                                  <span>AI Studio 雲端公開網址</span>
                                </span>
                                <span
                                  className={`font-mono-nums text-[11px] font-semibold ${
                                    deployStatus.sharedAppReachable ? 'text-emerald-500' : 'text-amber-500'
                                  }`}
                                >
                                  {deployStatus.sharedAppStatus ? `HTTP ${deployStatus.sharedAppStatus}` : '未連線'}
                                </span>
                              </div>
                              {deployStatus.sharedAppUrl && (
                                <a
                                  href={deployStatus.sharedAppUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] font-mono-nums text-[#EB0A1E] underline break-all block"
                                >
                                  {deployStatus.sharedAppUrl}
                                </a>
                              )}
                              <p className="text-[11px] text-zinc-500">{deployStatus.sharedAppMessage}</p>
                            </div>

                            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-zinc-800 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                  <Globe className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Firebase 網域（備援）</span>
                                </span>
                                <span
                                  className={`font-mono-nums text-[11px] font-semibold ${
                                    deployStatus.liveHostingReachable ? 'text-emerald-500' : 'text-amber-500'
                                  }`}
                                >
                                  {deployStatus.liveHostingStatus ? `HTTP ${deployStatus.liveHostingStatus}` : '未連線'}
                                </span>
                              </div>
                              <a
                                href={deployStatus.hostingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-mono-nums text-zinc-700 dark:text-zinc-300 underline break-all block"
                              >
                                {deployStatus.hostingUrl}
                              </a>
                              <p className="text-[11px] text-zinc-500">{deployStatus.liveHostingMessage}</p>
                            </div>
                          </div>

                          {/* Mobile-Friendly Zero-CLI Deployment & Billing Links */}
                          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-zinc-800 space-y-2.5 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                              iPhone / iPad 免終端機發布步驟與費用說明：
                            </p>
                            <p>
                              • <strong>推薦：Google AI Studio 雲端部署（無需電腦或終端機）</strong> — 用 iPhone / iPad Safari 開啟 AI Studio 專案，點擊右上角 <strong>Share / Deploy App</strong> 即可重新發布更新至公開網址；若遇需要計費帳戶授權，Cloud Run 提供每月免費額度，且不會未經確認自動扣款。
                            </p>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <a
                                href="https://aistudio.google.com/"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#EB0A1E] text-white font-semibold inline-flex items-center gap-1.5"
                              >
                                <span>開啟 Google AI Studio 發布</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              <a
                                href="https://console.firebase.google.com/project/toyota-niel-ai"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141619] text-zinc-800 dark:text-zinc-200 font-medium inline-flex items-center gap-1.5"
                              >
                                <span>Firebase 主控台 (toyota-niel-ai)</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              <a
                                href="https://console.cloud.google.com/billing"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141619] text-zinc-800 dark:text-zinc-200 font-medium inline-flex items-center gap-1.5"
                              >
                                <span>Google Cloud 帳單與預算上限設定</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Quick QR Code Share inside Admin */}
                  <WebsiteQrShareCard compact />

                  {/* Recent API Logs Table */}
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0C0E] p-5 space-y-3">
                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      近期 API 呼叫與錯誤／降級紀錄（最新 {apiLogsReport?.logs.length || 0} 筆）
                    </h4>
                    {!apiLogsReport || apiLogsReport.logs.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">
                        尚無 API 呼叫紀錄；當訪客使用跨品牌搜尋、AI 顧問或管理員進行官網查核時會記錄於此。
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {apiLogsReport.logs.map((entry) => (
                          <div
                            key={entry.id}
                            className="rounded-xl bg-white dark:bg-[#141619] border border-zinc-200 dark:border-zinc-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`font-semibold ${
                                    entry.cacheHit
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : entry.degraded || entry.statusCode >= 400
                                        ? 'text-amber-500'
                                        : 'text-sky-600 dark:text-sky-400'
                                  }`}
                                >
                                  {entry.cacheHit
                                    ? '快取命中 (0 成本)'
                                    : entry.degraded || entry.statusCode >= 400
                                      ? `降級／錯誤 (${entry.statusCode})`
                                      : '即時 Gemini 呼叫'}
                                </span>
                                <span className="font-mono-nums text-[11px] text-zinc-400">
                                  {entry.timestamp.slice(0, 19).replace('T', ' ')}
                                </span>
                                <span className="font-mono-nums text-[11px] text-zinc-400">
                                  {entry.latencyMs}ms
                                </span>
                              </div>
                              <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {entry.actionLabel}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">
                                {entry.endpoint} · {entry.detail}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
