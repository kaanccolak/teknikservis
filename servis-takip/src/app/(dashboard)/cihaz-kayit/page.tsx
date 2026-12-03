"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, RefObject } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import {
  SecondHandDeviceForm,
  type SecondHandRegisterInfo,
} from "./second-hand-form";

import PageGuideModal from "@/components/onboarding/PageGuideModal";
import YetkiYok from "@/components/YetkiYok";
import { WhatsAppBrandIcon } from "@/components/whatsapp-brand-icon";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TrPhoneInput } from "@/components/tr-phone-input";
import {
  parseDatetimeLocal,
  toDatetimeLocalValue,
} from "@/lib/datetime-local";
import { cn } from "@/lib/utils";
import {
  formatPriceForWa,
  sendWhatsApp,
  WA_SECOND_HAND_PURCHASE,
  WA_TEMPLATES,
} from "@/lib/whatsapp";
import {
  createServiceOrderSchema,
  type CreateServiceOrderFormValues,
} from "@/lib/validation/create-service-order";

type IdName = { id: string; name: string };
type CustomerSearchOrder = {
  id: string;
  orderNumber: string | null;
  serialNo: string | null;
  deviceTypeId: string | null;
  brandId: string | null;
  deviceModelId: string | null;
  deviceType: { name: string } | null;
  brand: { name: string } | null;
  deviceModel: { name: string } | null;
};
type CustomerSearchItem = {
  id: string;
  name: string;
  phone: string | null;
  orders: CustomerSearchOrder[];
};
type ReturnSearchResult = {
  id: string;
  orderNumber: string;
  serialNo: string | null;
  customer: { name: string; phone: string | null };
  deviceTypeId: string | null;
  brandId: string | null;
  deviceModelId: string | null;
  warrantyStatus: string;
  isTampered: boolean;
  complaint: string | null;
  accessories: string | null;
  physicalDamage: string | null;
};
type BayiSuggestionItem = {
  id: string;
  firmaAdi: string;
  yetkiliKisi: string;
  phone: string;
  phoneDigits: string;
};
type CariRow = {
  id: string;
  name: string;
  phone: string | null;
  taxOrTcNo: string | null;
};
type BayiRow = {
  id: string;
  bayiCode: string;
  firmaAdi: string;
  yetkiliKisi: string;
  phone: string;
  tcVergiNo: string;
};

const nativeSelectClassName =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60";

function handleEnterKey(
  e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  nextRef: RefObject<HTMLElement | null>,
) {
  if (e.key !== "Enter") return;
  if (e.currentTarget instanceof HTMLTextAreaElement && e.shiftKey) return;
  e.preventDefault();
  nextRef.current?.focus();
}

/** `**kalın**` parçalarını `<strong>` ile gösterir. */
function renderAiTeshisInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, j) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={j}>{part.slice(2, -2)}</strong>;
    }
    return <span key={j}>{part}</span>;
  });
}

function formatArrivedAtDisplay(datetimeLocal: string) {
  const d = parseDatetimeLocal(datetimeLocal);
  if (!d) return datetimeLocal;
  return d.toLocaleString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const defaultValuesBase: Omit<CreateServiceOrderFormValues, "arrivedAt"> = {
  customerName: "",
  phone: "",
  personnelId: "",
  arrivedByCargo: false,
  cargoInfo: "",
  deviceTypeId: "",
  brandId: "",
  deviceModelId: "",
  serialNo: "",
  noSerialNo: false,
  warrantyStatus: "no_warranty",
  isTampered: false,
  complaint: "",
  accessories: "",
  physicalDamage: "",
  estimatedPrice: "",
};

function getDefaultValues(): CreateServiceOrderFormValues {
  return {
    ...defaultValuesBase,
    arrivedAt: toDatetimeLocalValue(new Date()),
  };
}

function deviceSummaryFromLists(
  data: Pick<
    CreateServiceOrderFormValues,
    "deviceTypeId" | "brandId" | "deviceModelId"
  >,
  deviceTypes: IdName[],
  brands: IdName[],
  models: IdName[],
) {
  const dt = deviceTypes.find((x) => x.id === data.deviceTypeId)?.name;
  const br = brands.find((x) => x.id === data.brandId)?.name;
  const md = models.find((x) => x.id === data.deviceModelId)?.name;
  return [dt, br, md].filter(Boolean).join(" · ") || "—";
}

function CihazKayitServiceInner({
  onServiceOrderCreated,
}: {
  onServiceOrderCreated: (info: {
    id: string;
    orderNumber: string;
    customerName: string;
    customerPhone: string;
    serialNo: string | null;
    deviceModel: string;
    brand: string;
    deviceName: string;
    deviceTypeName?: string | null;
    complaint?: string | null;
  }) => void;
}) {
  const [deviceTypes, setDeviceTypes] = useState<IdName[]>([]);
  const [brands, setBrands] = useState<IdName[]>([]);
  const [models, setModels] = useState<IdName[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [showDateEditor, setShowDateEditor] = useState(false);
  const [customerResults, setCustomerResults] = useState<CustomerSearchItem[]>([]);
  const [bayiSuggestions, setBayiSuggestions] = useState<BayiSuggestionItem[]>([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerPanelOpen, setCustomerPanelOpen] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<{
    customer: CustomerSearchItem;
    order: CustomerSearchOrder;
  } | null>(null);
  const [cariDialogOpen, setCariDialogOpen] = useState(false);
  const [cariSearch, setCariSearch] = useState("");
  const [cariRows, setCariRows] = useState<CariRow[]>([]);
  const [cariLoading, setCariLoading] = useState(false);
  const [selectedCariId, setSelectedCariId] = useState<string | null>(null);
  const [selectedCariName, setSelectedCariName] = useState<string | null>(null);
  const [bayiDialogOpen, setBayiDialogOpen] = useState(false);
  const [bayiSearch, setBayiSearch] = useState("");
  const [bayiRows, setBayiRows] = useState<BayiRow[]>([]);
  const [bayiLoading, setBayiLoading] = useState(false);
  const [selectedBayiId, setSelectedBayiId] = useState<string | null>(null);
  const [selectedBayiName, setSelectedBayiName] = useState<string | null>(null);
  const [showInlineBayiForm, setShowInlineBayiForm] = useState(false);
  const [inlineBayiSaving, setInlineBayiSaving] = useState(false);
  const [inlineBayiForm, setInlineBayiForm] = useState({
    firmaAdi: "",
    yetkiliKisi: "",
    phone: "",
    vergiDairesi: "",
    tcVergiNo: "",
    grup: null as string | null,
  });
  const [isReturn, setIsReturn] = useState(false);
  const [returnSearchQuery, setReturnSearchQuery] = useState("");
  const [returnSearchResults, setReturnSearchResults] = useState<
    ReturnSearchResult[]
  >([]);
  const [returnSearchLoading, setReturnSearchLoading] = useState(false);
  const [personeller, setPersoneller] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [aktifPersonelIsAdmin, setAktifPersonelIsAdmin] = useState(true);
  const [aktifPersonelAdi, setAktifPersonelAdi] = useState<string | null>(null);
  const [canCreateRecord, setCanCreateRecord] = useState(true);
  const [canAssignPersonnel, setCanAssignPersonnel] = useState(false);
  const [isAtamaAcik, setIsAtamaAcik] = useState(false);
  const [isAtananPersonelId, setIsAtananPersonelId] = useState("");
  const [isAtamaModuAktif, setIsAtamaModuAktif] = useState(false);
  const [personelModuAktif, setPersonelModuAktif] = useState(false);
  const skipDeviceCascade = useRef(false);
  const skipBrandCascade = useRef(false);
  const [showAddDeviceType, setShowAddDeviceType] = useState(false);
  const [showAddBrand, setShowAddBrand] = useState(false);
  const [showAddModel, setShowAddModel] = useState(false);
  const [newDefinitionName, setNewDefinitionName] = useState("");
  const [savingDefinition, setSavingDefinition] = useState(false);
  const [teshisLoading, setTeshisLoading] = useState(false);
  const [teshisSonuc, setTeshisSonuc] = useState<string | null>(null);
  const [dinleniyorKayit, setDinleniyorKayit] = useState<
    "complaint" | "accessories" | "physicalDamage" | "cargoInfo" | null
  >(null);
  const [sesliKayitLoading, setSesliKayitLoading] = useState(false);
  const [fiyatOnerisiLoading, setFiyatOnerisiLoading] = useState(false);
  const [fiyatOnerisi, setFiyatOnerisi] = useState<{
    text: string;
    minFiyat: number | null;
    maxFiyat: number | null;
    ortFiyat: number | null;
    gecmisKayitSayisi: number;
    benzerlikTuru: string | null;
  } | null>(null);
  const [mevcutMusteriModal, setMevcutMusteriModal] = useState<{
    mevcutAd: string;
    yeniAd: string;
    phone: string;
    onConfirm: (forceNew: boolean) => void;
  } | null>(null);

  const customerNameRef = useRef<HTMLInputElement | null>(null);
  const phoneRef = useRef<HTMLInputElement | null>(null);
  const deviceTypeRef = useRef<HTMLSelectElement | null>(null);
  const brandRef = useRef<HTMLSelectElement | null>(null);
  const modelRef = useRef<HTMLSelectElement | null>(null);
  const serialNoRef = useRef<HTMLInputElement | null>(null);
  const complaintRef = useRef<HTMLTextAreaElement | null>(null);
  const accessoriesRef = useRef<HTMLTextAreaElement | null>(null);
  const physicalDamageRef = useRef<HTMLTextAreaElement | null>(null);
  const submitRef = useRef<HTMLButtonElement | null>(null);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateServiceOrderFormValues>({
    resolver: zodResolver(createServiceOrderSchema),
    defaultValues: getDefaultValues(),
  });

  const deviceTypeId = watch("deviceTypeId");
  const brandId = watch("brandId");
  const arrivedByCargo = watch("arrivedByCargo");
  const noSerialNo = watch("noSerialNo");
  const arrivedAt = watch("arrivedAt");
  const customerName = watch("customerName");
  const formValues = watch();

  const isDirty = useMemo(() => {
    const textFields = [
      formValues.customerName,
      formValues.phone,
      formValues.cargoInfo,
      formValues.serialNo,
      formValues.complaint,
      formValues.accessories,
      formValues.physicalDamage,
      formValues.estimatedPrice,
    ];
    const hasText = textFields.some((v) => (v ?? "").trim() !== "");
    const hasSelection =
      (formValues.deviceTypeId ?? "") !== "" ||
      (formValues.brandId ?? "") !== "" ||
      (formValues.deviceModelId ?? "") !== "";
    const hasToggle =
      formValues.arrivedByCargo === true ||
      formValues.noSerialNo === true ||
      formValues.isTampered === true ||
      formValues.warrantyStatus === "guaranteed";
    return hasText || hasSelection || hasToggle;
  }, [formValues]);

  useEffect(() => {
    window.__formIsDirty = isDirty;
  }, [isDirty]);

  useEffect(() => {
    const isAdmin = sessionStorage.getItem("activePersonnelIsAdmin");
    setAktifPersonelIsAdmin(isAdmin === null || isAdmin === "true");

    const isAtamaMod = sessionStorage.getItem("isAtamaModuAktif");
    setIsAtamaModuAktif(isAtamaMod === "true");

    const aktifPersonelId = sessionStorage.getItem("activePersonnelId");
    setPersonelModuAktif(aktifPersonelId !== null);

    if (isAdmin === "false") {
      const aktifPersonelAdi = sessionStorage.getItem("activePersonnelName");
      if (aktifPersonelId) {
        setValue("personnelId", aktifPersonelId);
      }
      if (aktifPersonelAdi) {
        setAktifPersonelAdi(aktifPersonelAdi);
      }

      const permsRaw = sessionStorage.getItem("activePersonnelPermissions");
      if (permsRaw) {
        try {
          const perms = JSON.parse(permsRaw) as Record<string, boolean>;
          setCanCreateRecord(!!perms["canCreateRecord"]);
          setCanAssignPersonnel(!!perms["canAssignPersonnel"]);
        } catch {
          setCanCreateRecord(false);
          setCanAssignPersonnel(false);
        }
      } else {
        setCanCreateRecord(false);
      }
    }
  }, [setValue]);

  useEffect(() => {
    void fetch("/api/personnel")
      .then((r) => r.json())
      .then((data: { id: string; name: string }[]) => {
        if (Array.isArray(data)) setPersoneller(data);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty]);

  useEffect(() => {
    return () => {
      window.__formIsDirty = false;
    };
  }, []);

  const loadDeviceTypes = useCallback(async () => {
    setListError(null);
    try {
      const res = await fetch("/api/device-types");
      const data = await res.json();
      if (!res.ok) {
        setListError(data.error ?? "Cihaz türleri alınamadı");
        return;
      }
      setDeviceTypes(data);
    } catch {
      setListError("Cihaz türleri alınamadı");
    }
  }, []);

  useEffect(() => {
    void loadDeviceTypes();
  }, [loadDeviceTypes]);

  useEffect(() => {
    if (skipDeviceCascade.current) {
      skipDeviceCascade.current = false;
      return;
    }
    setValue("brandId", "");
    setValue("deviceModelId", "");
    setBrands([]);
    setModels([]);
    if (!deviceTypeId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/brands?deviceTypeId=${encodeURIComponent(deviceTypeId)}`,
        );
        const data = await res.json();
        if (!res.ok) {
          if (!cancelled) toast.error(data.error ?? "Markalar yüklenemedi");
          return;
        }
        if (!cancelled) setBrands(data);
      } catch {
        if (!cancelled) toast.error("Markalar yüklenemedi");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deviceTypeId, setValue]);

  useEffect(() => {
    if (skipBrandCascade.current) {
      skipBrandCascade.current = false;
      return;
    }
    setValue("deviceModelId", "");
    setModels([]);
    if (!brandId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/models?brandId=${encodeURIComponent(brandId)}`,
        );
        const data = await res.json();
        if (!res.ok) {
          if (!cancelled) toast.error(data.error ?? "Modeller yüklenemedi");
          return;
        }
        if (!cancelled) setModels(data);
      } catch {
        if (!cancelled) toast.error("Modeller yüklenemedi");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [brandId, setValue]);

  useEffect(() => {
    if (!isReturn || returnSearchQuery.trim().length < 2) {
      setReturnSearchResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setReturnSearchLoading(true);
      try {
        const res = await fetch(
          `/api/service-orders?search=${encodeURIComponent(returnSearchQuery.trim())}&limit=5`,
        );
        const data = await res.json();
        const orders = Array.isArray(data.orders)
          ? data.orders
          : Array.isArray(data)
            ? data
            : [];
        setReturnSearchResults(orders as ReturnSearchResult[]);
      } catch {
        setReturnSearchResults([]);
      } finally {
        setReturnSearchLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [returnSearchQuery, isReturn]);

  useEffect(() => {
    const q = (customerName ?? "").trim();
    if (q.length < 3) {
      setCustomerLoading(false);
      setCustomerResults([]);
      setBayiSuggestions([]);
      setCustomerPanelOpen(false);
      return;
    }
    const t = window.setTimeout(async () => {
      setCustomerLoading(true);
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as
          | { customers: CustomerSearchItem[]; bayiler: BayiSuggestionItem[] }
          | { error?: string };
        if (!res.ok) {
          setCustomerResults([]);
          setBayiSuggestions([]);
          setCustomerPanelOpen(false);
          return;
        }
        const rows = (data as { customers: CustomerSearchItem[] }).customers ?? [];
        const bayiRows =
          (data as { bayiler: BayiSuggestionItem[] }).bayiler ?? [];
        setCustomerResults(rows);
        setBayiSuggestions(bayiRows);
        setCustomerPanelOpen(rows.length > 0 || bayiRows.length > 0);
      } catch {
        setCustomerResults([]);
        setBayiSuggestions([]);
        setCustomerPanelOpen(false);
      } finally {
        setCustomerLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [customerName]);

  useEffect(() => {
    if (!cariDialogOpen) return;
    let cancelled = false;
    setCariLoading(true);
    const query =
      cariSearch.trim().length >= 2
        ? `?q=${encodeURIComponent(cariSearch.trim())}`
        : "";
    void fetch(`/api/cari${query}`)
      .then((r) => r.json())
      .then((data: unknown) => {
        if (cancelled) return;
        if (Array.isArray(data)) setCariRows(data as CariRow[]);
        else setCariRows([]);
      })
      .catch(() => {
        if (!cancelled) setCariRows([]);
      })
      .finally(() => {
        if (!cancelled) setCariLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cariSearch, cariDialogOpen]);

  useEffect(() => {
    if (!bayiDialogOpen) return;
    const q = bayiSearch.trim();
    const t = window.setTimeout(async () => {
      setBayiLoading(true);
      try {
        const qs = q ? `?search=${encodeURIComponent(q)}` : "";
        const res = await fetch(`/api/bayiler${qs}`);
        const data = (await res.json()) as BayiRow[] | { error?: string };
        if (!res.ok) {
          setBayiRows([]);
          return;
        }
        setBayiRows(data as BayiRow[]);
      } catch {
        setBayiRows([]);
      } finally {
        setBayiLoading(false);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [bayiDialogOpen, bayiSearch]);

  function normalizePhoneForInput(phone: string | null): string {
    if (!phone) return "";
    const digits = phone.replace(/\D/g, "");
    if (digits.startsWith("90")) return digits.slice(2, 12);
    if (digits.startsWith("0")) return digits.slice(1, 11);
    return digits.slice(0, 10);
  }

  async function applyOrderToForm(customer: CustomerSearchItem, order: CustomerSearchOrder) {
    const phoneInput = normalizePhoneForInput(customer.phone);
    setValue("customerName", customer.name, { shouldDirty: true });
    setValue("phone", phoneInput, { shouldDirty: true });

    const dtId = order.deviceTypeId ?? "";
    const brId = order.brandId ?? "";
    const mdId = order.deviceModelId ?? "";
    if (dtId && brId && mdId) {
      try {
        const [brRes, mdRes] = await Promise.all([
          fetch(`/api/brands?deviceTypeId=${encodeURIComponent(dtId)}`),
          fetch(`/api/models?brandId=${encodeURIComponent(brId)}`),
        ]);
        const brData = (await brRes.json()) as IdName[] | { error?: string };
        const mdData = (await mdRes.json()) as IdName[] | { error?: string };
        if (brRes.ok) setBrands(brData as IdName[]);
        if (mdRes.ok) setModels(mdData as IdName[]);
      } catch {
        // Liste yüklenemezse mevcut alanları yine de doldur.
      }
      skipDeviceCascade.current = true;
      skipBrandCascade.current = true;
      setValue("deviceTypeId", dtId, { shouldDirty: true });
      setValue("brandId", brId, { shouldDirty: true });
      setValue("deviceModelId", mdId, { shouldDirty: true });
    }
    setValue("serialNo", order.serialNo ?? "", { shouldDirty: true });
    setValue("noSerialNo", false, { shouldDirty: true });
    setSelectedBayiId(null);
    setSelectedBayiName(null);
    setCustomerPanelOpen(false);
    toast.success("Bilgiler aktarıldı");
  }

  const importFromOrder = useCallback(
    async (order: ReturnSearchResult) => {
      setValue("customerName", order.customer.name);
      setValue(
        "phone",
        order.customer.phone ? normalizePhoneForInput(order.customer.phone) : "",
      );
      setValue(
        "warrantyStatus",
        (order.warrantyStatus as "guaranteed" | "no_warranty") ?? "no_warranty",
      );
      setValue("isTampered", order.isTampered);
      setValue("complaint", order.complaint ?? "");
      setValue("accessories", order.accessories ?? "");
      setValue("physicalDamage", order.physicalDamage ?? "");

      if (order.deviceTypeId && order.brandId && order.deviceModelId) {
        try {
          const [brRes, mdRes] = await Promise.all([
            fetch(
              `/api/brands?deviceTypeId=${encodeURIComponent(order.deviceTypeId)}`,
            ),
            fetch(`/api/models?brandId=${encodeURIComponent(order.brandId)}`),
          ]);
          const brData = await brRes.json();
          const mdData = await mdRes.json();
          if (Array.isArray(brData)) setBrands(brData);
          if (Array.isArray(mdData)) setModels(mdData);
        } catch {
          /* sessizce geç */
        }

        skipDeviceCascade.current = true;
        skipBrandCascade.current = true;
        setValue("deviceTypeId", order.deviceTypeId);
        setValue("brandId", order.brandId);
        setValue("deviceModelId", order.deviceModelId);
      }

      setReturnSearchResults([]);
      setReturnSearchQuery("");
      toast.success(`#${order.orderNumber} kaydından bilgiler aktarıldı`);
    },
    [setValue],
  );

  function applyOnlyCustomer(customer: CustomerSearchItem) {
    const phoneInput = normalizePhoneForInput(customer.phone);
    setValue("customerName", customer.name, { shouldDirty: true });
    setValue("phone", phoneInput, { shouldDirty: true });
    setSelectedBayiId(null);
    setSelectedBayiName(null);
    setCustomerPanelOpen(false);
    toast.success("Bilgiler aktarıldı");
  }

  function applyBayiToForm(bayi: BayiSuggestionItem) {
    setValue("customerName", bayi.firmaAdi, { shouldDirty: true });
    setValue("phone", normalizePhoneForInput(bayi.phone), { shouldDirty: true });
    setSelectedBayiId(bayi.id);
    setSelectedBayiName(bayi.firmaAdi);
    setCustomerPanelOpen(false);
    toast.success(`Bayi seçildi: ${bayi.firmaAdi}`);
  }

  function orderSummary(order: CustomerSearchOrder) {
    return `${order.deviceType?.name ?? "—"} / ${order.brand?.name ?? "—"} / ${
      order.deviceModel?.name ?? "—"
    }`;
  }

  async function submitOrder(
    data: CreateServiceOrderFormValues,
    forceNewCustomer: boolean,
  ) {
    if (personelModuAktif && !data.personnelId) {
      toast.error("Lütfen kaydı yapan personeli seçin");
      return;
    }

    const payload = createServiceOrderSchema.parse(data);
    try {
      const res = await fetch("/api/service-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          cariId: selectedCariId ?? undefined,
          bayiId: selectedBayiId ?? undefined,
          personnelId: isAtananPersonelId || data.personnelId || undefined,
          assignedPersonnelId: isAtananPersonelId || undefined,
          isReturn,
          forceNewCustomer,
        }),
      });
      const json = (await res.json()) as {
        id?: string;
        orderNumber?: string;
        order?: {
          id: string;
          customerName: string;
          customerPhone: string;
          serialNo: string | null;
          deviceModel: string;
          brand: string;
        };
        error?: string;
      };

      if (!res.ok) {
        toast.error(json.error ?? "Kayıt başarısız");
        return;
      }

      if (json.orderNumber && json.order) {
        (window as unknown as Record<string, unknown>)._isAtananPersonelId = isAtananPersonelId;
        toast.success("Kayıt oluşturuldu");
        const deviceName = deviceSummaryFromLists(
          payload,
          deviceTypes,
          brands,
          models,
        );
        onServiceOrderCreated({
          id: json.order.id,
          orderNumber: json.orderNumber,
          customerName: json.order.customerName,
          customerPhone: json.order.customerPhone,
          serialNo: json.order.serialNo,
          deviceModel: json.order.deviceModel,
          brand: json.order.brand,
          deviceName,
          deviceTypeName: payload.deviceTypeId
            ? deviceTypes.find((d) => d.id === payload.deviceTypeId)?.name ?? null
            : null,
          complaint: payload.complaint ?? null,
        });
        reset(getDefaultValues());
        window.__formIsDirty = false;
        setShowDateEditor(false);
        setCustomerResults([]);
        setCustomerPanelOpen(false);
        setPendingSelection(null);
        setSelectedCariId(null);
        setSelectedCariName(null);
        setSelectedBayiId(null);
        setSelectedBayiName(null);
        setIsReturn(false);
      }
    } catch {
      toast.error("Bağlantı hatası. Tekrar deneyin.");
    }
  }

  async function onSubmit(data: CreateServiceOrderFormValues) {
    if (!canCreateRecord) {
      toast.error("Cihaz kaydı yapma yetkiniz bulunmuyor.");
      return;
    }

    // Telefon varsa mevcut müşteri kontrolü yap (bayi kaydında atla)
    if (data.phone && data.phone.trim()) {
      try {
        if (!selectedBayiId) {
          const res = await fetch(
            `/api/customers/by-phone?phone=${encodeURIComponent(data.phone)}`,
          );
          const json = (await res.json()) as {
            customer: { id: string; name: string } | null;
          };
          if (
            json.customer &&
            json.customer.name.trim().toLowerCase() !==
              data.customerName.trim().toLowerCase()
          ) {
            // Farklı isim — modal aç
            await new Promise<void>((resolve) => {
              setMevcutMusteriModal({
                mevcutAd: json.customer!.name,
                yeniAd: data.customerName,
                phone: data.phone,
                onConfirm: (forceNew) => {
                  setMevcutMusteriModal(null);
                  void submitOrder(data, forceNew);
                  resolve();
                },
              });
            });
            return;
          }
        }
      } catch {
        // hata olursa normal devam et
      }
    }

    void submitOrder(data, !!selectedBayiId);
  }

  async function createInlineBayi() {
    if (inlineBayiForm.firmaAdi.trim().length < 2) {
      toast.error("Firma adı zorunludur");
      return;
    }
    if (inlineBayiForm.yetkiliKisi.trim().length < 2) {
      toast.error("Yetkili kişi zorunludur");
      return;
    }
    const phoneDigits = inlineBayiForm.phone.replace(/\D/g, "");
    if (phoneDigits.length !== 10 || !phoneDigits.startsWith("5")) {
      toast.error("Telefon 10 haneli ve 5 ile başlamalıdır");
      return;
    }
    if (inlineBayiForm.tcVergiNo.trim().length < 10) {
      toast.error("TC/Vergi no zorunludur");
      return;
    }
    setInlineBayiSaving(true);
    try {
      const res = await fetch("/api/bayiler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...inlineBayiForm,
          grup: inlineBayiForm.grup || null,
        }),
      });
      const data = (await res.json()) as BayiRow | { error?: string };
      if (!res.ok) {
        toast.error((data as { error?: string }).error ?? "Bayi eklenemedi");
        return;
      }
      const created = data as BayiRow;
      setSelectedBayiId(created.id);
      setSelectedBayiName(created.firmaAdi);
      setValue("customerName", created.firmaAdi, { shouldDirty: true });
      setValue("phone", normalizePhoneForInput(created.phone), { shouldDirty: true });
      setShowInlineBayiForm(false);
      setInlineBayiForm({
        firmaAdi: "",
        yetkiliKisi: "",
        phone: "",
        vergiDairesi: "",
        tcVergiNo: "",
        grup: null,
      });
      setBayiSearch("");
      setBayiDialogOpen(false);
      toast.success(`Bayi eklendi: ${created.firmaAdi}`);
    } catch {
      toast.error("Bağlantı hatası");
    } finally {
      setInlineBayiSaving(false);
    }
  }

  async function handleAddDeviceType() {
    if (!newDefinitionName.trim()) return;
    setSavingDefinition(true);
    try {
      const res = await fetch("/api/device-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newDefinitionName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Eklenemedi");
        return;
      }
      await loadDeviceTypes();
      setValue("deviceTypeId", data.id);
      setShowAddDeviceType(false);
      setNewDefinitionName("");
      toast.success("Cihaz türü eklendi");
    } finally {
      setSavingDefinition(false);
    }
  }

  async function handleAddBrand() {
    if (!newDefinitionName.trim() || !deviceTypeId) return;
    setSavingDefinition(true);
    try {
      const res = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newDefinitionName.trim(),
          deviceTypeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Eklenemedi");
        return;
      }
      // Markaları yeniden yükle
      const brandsRes = await fetch(
        `/api/brands?deviceTypeId=${encodeURIComponent(deviceTypeId)}`,
      );
      const brandsData = await brandsRes.json();
      setBrands(brandsData);
      skipBrandCascade.current = true;
      setValue("brandId", data.id);
      setShowAddBrand(false);
      setNewDefinitionName("");
      toast.success("Marka eklendi");
    } finally {
      setSavingDefinition(false);
    }
  }

  async function handleAddModel() {
    if (!newDefinitionName.trim() || !brandId) return;
    setSavingDefinition(true);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newDefinitionName.trim(),
          brandId,
          deviceTypeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Eklenemedi");
        return;
      }
      // Modelleri yeniden yükle
      const modelsRes = await fetch(
        `/api/models?brandId=${encodeURIComponent(brandId)}`,
      );
      const modelsData = await modelsRes.json();
      setModels(modelsData);
      setValue("deviceModelId", data.id);
      setShowAddModel(false);
      setNewDefinitionName("");
      toast.success("Model eklendi");
    } finally {
      setSavingDefinition(false);
    }
  }

  async function handleArizaTeshis() {
    const complaint = watch("complaint");
    const deviceTypeVal =
      deviceTypes.find((t) => t.id === deviceTypeId)?.name ?? "";
    const brandVal = brands.find((b) => b.id === brandId)?.name ?? "";
    const modelVal =
      models.find((m) => m.id === watch("deviceModelId"))?.name ?? "";
    const cihaz = [deviceTypeVal, brandVal, modelVal].filter(Boolean).join(" / ");

    if (!complaint?.trim() && !cihaz) {
      toast.error("Önce şikayet bilgisi veya cihaz bilgisi girin");
      return;
    }

    setTeshisLoading(true);
    setTeshisSonuc(null);

    try {
      const res = await fetch("/api/ai-teshis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cihaz: cihaz || "Belirtilmemiş",
          sikayet: complaint?.trim() || "Belirtilmemiş",
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        toast.error(data.error ?? "Teşhis yapılamadı");
        return;
      }
      setTeshisSonuc(data.text);
    } catch {
      toast.error("Bağlantı hatası");
    } finally {
      setTeshisLoading(false);
    }
  }

  function sesliYazBasla(
    hedef: "complaint" | "accessories" | "physicalDamage" | "cargoInfo",
  ) {
    if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
      toast.error("Tarayıcınız ses tanımayı desteklemiyor. Chrome veya Edge kullanın.");
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Web Speech API
    const w = window as any;
    const SpeechRecognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = "tr-TR";
    recognition.continuous = false;
    recognition.interimResults = false;
    setDinleniyorKayit(hedef);
    recognition.onresult = (event: { results: { 0: { 0: { transcript: string } } } }) => {
      const transcript = event.results[0][0].transcript as string;
      setDinleniyorKayit(null);
      void aiKayitNotDuzenle(transcript, hedef);
    };
    recognition.onerror = () => {
      setDinleniyorKayit(null);
      toast.error("Ses tanıma başarısız, tekrar deneyin");
    };
    recognition.onend = () => setDinleniyorKayit(null);
    recognition.start();
  }

  async function aiKayitNotDuzenle(
    hamMetin: string,
    hedef: "complaint" | "accessories" | "physicalDamage" | "cargoInfo",
  ) {
    setSesliKayitLoading(true);
    try {
      const res = await fetch("/api/ai-servis-notu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hamMetin, hedef: "note" }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        toast.error(data.error ?? "Düzenleme başarısız");
        return;
      }
      setValue(hedef, data.text, { shouldDirty: true });
      toast.success("AI metni düzenledi");
    } catch {
      toast.error("Bağlantı hatası");
    } finally {
      setSesliKayitLoading(false);
    }
  }

  async function handleFiyatOnerisi() {
    const complaint = watch("complaint");
    const deviceTypeVal =
      deviceTypes.find((t) => t.id === deviceTypeId)?.name ?? "";
    const brandVal = brands.find((b) => b.id === brandId)?.name ?? "";
    const modelVal =
      models.find((m) => m.id === watch("deviceModelId"))?.name ?? "";
    const cihaz = [deviceTypeVal, brandVal, modelVal].filter(Boolean).join(" / ");

    if (!cihaz && !complaint?.trim()) {
      toast.error("Önce cihaz bilgisi veya şikayet girin");
      return;
    }

    setFiyatOnerisiLoading(true);
    setFiyatOnerisi(null);

    try {
      const res = await fetch("/api/ai-fiyat-onerisi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cihaz: cihaz || "Belirtilmemiş",
          sikayet: complaint?.trim() || "Belirtilmemiş",
        }),
      });
      const raw = (await res.json()) as {
        text?: string;
        minFiyat?: number | null;
        maxFiyat?: number | null;
        ortFiyat?: number | null;
        gecmisKayitSayisi?: number;
        benzerlikTuru?: string | null;
        error?: string;
      };
      if (!res.ok) {
        toast.error(raw.error ?? "Öneri yapılamadı");
        return;
      }
      if (!raw.text) {
        toast.error(raw.error ?? "Öneri yapılamadı");
        return;
      }
      setFiyatOnerisi({
        text: raw.text,
        minFiyat: raw.minFiyat ?? null,
        maxFiyat: raw.maxFiyat ?? null,
        ortFiyat: raw.ortFiyat ?? null,
        gecmisKayitSayisi: raw.gecmisKayitSayisi ?? 0,
        benzerlikTuru: raw.benzerlikTuru ?? null,
      });
    } catch {
      toast.error("Bağlantı hatası");
    } finally {
      setFiyatOnerisiLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Cihaz kayıt</h1>
        <p className="mt-1 text-sm text-slate-600">
          Yeni servis kaydı oluşturun. Tanımlar sayfasından cihaz türü, marka ve
          model ekleyebilirsiniz.
        </p>
      </div>

      {listError ? (
        <p className="text-sm text-destructive" role="alert">
          {listError}
        </p>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        {!canCreateRecord && (
          <div
            style={{
              background: "#fef2f2",
              border: "1px solid #fca5a5",
              borderRadius: "8px",
              padding: "12px 16px",
              marginBottom: "16px",
              fontSize: "13px",
              color: "#dc2626",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            🔒 Cihaz kaydı yapma yetkiniz bulunmuyor. Yöneticinizle iletişime geçin.
          </div>
        )}
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="min-w-0 flex-1 space-y-6">
            <Card className="border-slate-200/80 bg-white shadow-sm">
            <CardHeader>
              <CardTitle>Müşteri bilgileri</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="customerName">
                    Ad soyad <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setCariDialogOpen(true);
                        setCariSearch("");
                        setCariRows([]);
                      }}
                    >
                      <Building2 className="mr-1 size-4" />
                      Cari Seç
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setBayiDialogOpen(true);
                        setBayiSearch("");
                        setShowInlineBayiForm(false);
                      }}
                    >
                      Bayi Seç
                    </Button>
                  </div>
                </div>
                <Controller
                  name="customerName"
                  control={control}
                  render={({ field }) => (
                    <Input
                      id="customerName"
                      type="text"
                      autoComplete="name"
                      aria-invalid={!!errors.customerName}
                      value={field.value ?? ""}
                      onChange={(e) => {
                        field.onChange(e);
                        if (!e.target.value.trim()) {
                          setCustomerResults([]);
                          setBayiSuggestions([]);
                          setCustomerPanelOpen(false);
                        }
                      }}
                      onBlur={field.onBlur}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setCustomerPanelOpen(false);
                          return;
                        }
                        handleEnterKey(e, phoneRef);
                      }}
                      ref={(el) => {
                        field.ref(el);
                        customerNameRef.current = el as HTMLInputElement | null;
                      }}
                    />
                  )}
                />
                {errors.customerName ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errors.customerName.message}
                  </p>
                ) : null}
                {selectedCariId && selectedCariName ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm text-slate-700">
                    <span>🏢 {selectedCariName}</span>
                    <button
                      type="button"
                      className="text-slate-500 hover:text-slate-800"
                      onClick={() => {
                        setSelectedCariId(null);
                        setSelectedCariName(null);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : null}
                {selectedBayiId && selectedBayiName ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm text-slate-700">
                    <span>Bayi: {selectedBayiName}</span>
                    <button
                      type="button"
                      className="text-slate-500 hover:text-slate-800"
                      onClick={() => {
                        setSelectedBayiId(null);
                        setSelectedBayiName(null);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="phone">Telefon</Label>
                <Controller
                  name="phone"
                  control={control}
                  render={({ field }) => (
                    <TrPhoneInput
                      ref={phoneRef}
                      id="phone"
                      aria-invalid={!!errors.phone}
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                      onBlur={field.onBlur}
                      onKeyDown={(e) => handleEnterKey(e, deviceTypeRef)}
                    />
                  )}
                />
                {errors.phone ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errors.phone.message}
                  </p>
                ) : null}
              </div>
            </CardContent>
            </Card>

            {personelModuAktif && (
            <Card className="border-slate-200/80 bg-white shadow-sm">
              <CardHeader>
                <CardTitle>Kaydı Yapan Personel</CardTitle>
                <CardDescription>Bu kaydı hangi personel oluşturdu?</CardDescription>
              </CardHeader>
              <CardContent>
                {aktifPersonelIsAdmin ? (
                  <>
                    <Controller
                      name="personnelId"
                      control={control}
                      render={({ field }) => (
                        <select
                          value={field.value}
                          onChange={(e) => field.onChange(e.target.value)}
                          className={nativeSelectClassName}
                          disabled={personeller.length === 0}
                          aria-invalid={!!errors.personnelId}
                        >
                          <option value="">
                            {personeller.length === 0 ? "Yükleniyor..." : "Personel seçin"}
                          </option>
                          {personeller.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      )}
                    />
                    {errors.personnelId ? (
                      <p className="text-sm text-red-500 mt-1">{errors.personnelId.message}</p>
                    ) : null}
                  </>
                ) : aktifPersonelAdi ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 14px", background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
                    <div style={{ width: "34px", height: "34px", borderRadius: "50%", background: "#111827", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "14px", fontWeight: 700, color: "white", flexShrink: 0 }}>
                      {aktifPersonelAdi.charAt(0).toUpperCase()}
                    </div>
                    <span style={{ fontSize: "14px", fontWeight: 600, color: "#111827" }}>{aktifPersonelAdi}</span>
                  </div>
                ) : null}
              </CardContent>
            </Card>
            )}

            {/* İş Atama — sadece canAssignPersonnel yetkisi varsa */}
            {(aktifPersonelIsAdmin || canAssignPersonnel) && isAtamaModuAktif && (
              <Card className="border-slate-200/80 bg-white shadow-sm">
                <CardHeader
                  className="cursor-pointer select-none"
                  onClick={() => setIsAtamaAcik((v) => !v)}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div>
                      <CardTitle>İş Atama</CardTitle>
                      <CardDescription>Bu kaydı bir personele ata (opsiyonel)</CardDescription>
                    </div>
                    <span style={{ fontSize: "18px", color: "#6b7280" }}>{isAtamaAcik ? "▲" : "▼"}</span>
                  </div>
                </CardHeader>
                {isAtamaAcik && (
                  <CardContent>
                    <select
                      value={isAtananPersonelId}
                      onChange={(e) => setIsAtananPersonelId(e.target.value)}
                      className={nativeSelectClassName}
                      disabled={personeller.length === 0}
                    >
                      <option value="">Personel seçin (opsiyonel)</option>
                      {personeller.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-500 mt-2">
                      Seçilen personele WhatsApp bildirimi gönderilecek.
                    </p>
                  </CardContent>
                )}
              </Card>
            )}

            <Card className="border-slate-200/80 bg-white shadow-sm">
          <CardHeader>
            <CardTitle>Teslim Bilgileri</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "14px",
                  color: "#374151",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={isReturn}
                  onChange={(e) => {
                    setIsReturn(e.target.checked);
                    if (!e.target.checked) {
                      setReturnSearchQuery("");
                      setReturnSearchResults([]);
                    }
                  }}
                  style={{ width: "16px", height: "16px", cursor: "pointer" }}
                />
                Cihaz Tekrar Geldi
              </label>

              {isReturn && (
                <div style={{ marginTop: "12px" }}>
                  <input
                    type="text"
                    value={returnSearchQuery}
                    onChange={(e) => setReturnSearchQuery(e.target.value)}
                    placeholder="Kayıt numarası ya da seri numarası girin"
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px",
                      fontSize: "14px",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                  {returnSearchLoading && (
                    <p
                      style={{
                        fontSize: "13px",
                        color: "#6b7280",
                        marginTop: "6px",
                      }}
                    >
                      Aranıyor…
                    </p>
                  )}
                  {returnSearchResults.length > 0 && (
                    <div
                      style={{
                        marginTop: "6px",
                        border: "1px solid #e5e7eb",
                        borderRadius: "8px",
                        overflow: "hidden",
                        background: "white",
                      }}
                    >
                      {returnSearchResults.map((order) => (
                        <div
                          key={order.id}
                          style={{
                            padding: "10px 14px",
                            borderBottom: "1px solid #f3f4f6",
                            cursor: "pointer",
                          }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background = "#f9fafb")
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.background = "white")
                          }
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <div>
                              <span
                                style={{
                                  fontWeight: "600",
                                  fontSize: "13px",
                                  color: "#1f2937",
                                }}
                              >
                                #{order.orderNumber}
                              </span>
                              {order.serialNo && (
                                <span
                                  style={{
                                    fontSize: "12px",
                                    color: "#6b7280",
                                    marginLeft: "8px",
                                  }}
                                >
                                  Seri: {order.serialNo}
                                </span>
                              )}
                              <div
                                style={{
                                  fontSize: "13px",
                                  color: "#374151",
                                  marginTop: "2px",
                                }}
                              >
                                {order.customer.name}
                                {order.customer.phone &&
                                  ` · ${order.customer.phone}`}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void importFromOrder(order)}
                              style={{
                                padding: "6px 12px",
                                background: "#7c3aed",
                                color: "white",
                                border: "none",
                                borderRadius: "6px",
                                fontSize: "12px",
                                fontWeight: "500",
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Bilgileri Aktar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "14px",
                  color: "#374151",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={arrivedByCargo}
                  onChange={(e) =>
                    setValue("arrivedByCargo", e.target.checked, {
                      shouldDirty: true,
                    })
                  }
                  style={{ width: "16px", height: "16px", cursor: "pointer" }}
                />
                Cihaz kargo ile geldi
              </label>
            </div>
            <div className={cn("space-y-2", !arrivedByCargo && "hidden")}>
              <Label htmlFor="cargoInfo">Kargo bilgisi</Label>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <Input
                  id="cargoInfo"
                  autoComplete="off"
                  placeholder="MNG Kargo ile geldi kargo ücreti 300TL tuttu"
                  {...register("cargoInfo")}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => sesliYazBasla("cargoInfo")}
                  disabled={dinleniyorKayit !== null || sesliKayitLoading}
                  style={{
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    border: "none",
                    background:
                      dinleniyorKayit === "cargoInfo"
                        ? "#dc2626"
                        : "linear-gradient(135deg, #4f46e5, #7c3aed)",
                    color: "white",
                    fontSize: "11px",
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {dinleniyorKayit === "cargoInfo" ? "🔴 Dinleniyor..." : "🎤"}
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4">
              <Label>Geliş tarihi ve saati</Label>
              {!showDateEditor ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-slate-700">
                    {formatArrivedAtDisplay(
                      arrivedAt ?? toDatetimeLocalValue(new Date()),
                    )}
                  </span>
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => setShowDateEditor(true)}
                  >
                    Tarihi değiştir
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Input
                      type="datetime-local"
                      className="w-auto min-w-[16rem]"
                      aria-invalid={!!errors.arrivedAt}
                      {...register("arrivedAt")}
                    />
                    {errors.arrivedAt ? (
                      <p className="text-sm text-destructive" role="alert">
                        {errors.arrivedAt.message}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowDateEditor(false)}
                  >
                    Kapat
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
            </Card>

            <Card className="border-slate-200/80 bg-white shadow-sm">
          <CardHeader>
            <CardTitle>Cihaz bilgileri</CardTitle>
            <CardDescription>
              Listeler boşsa önce Tanımlar sayfasından ekleyin.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>
                  Cihaz türü <span className="text-destructive">*</span>
                </Label>
                <div
                  style={{
                    display: "flex",
                    gap: "8px",
                    alignItems: "center",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <Controller
                    name="deviceTypeId"
                    control={control}
                    render={({ field }) => (
                      <select
                        ref={deviceTypeRef}
                        id="form-device-type"
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value)}
                        onKeyDown={(e) => handleEnterKey(e, brandRef)}
                        aria-invalid={!!errors.deviceTypeId}
                        className={nativeSelectClassName}
                      >
                        <option value="">Cihaz türü seçin</option>
                        {deviceTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}
                  />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDefinitionName("");
                      setShowAddDeviceType(true);
                    }}
                    style={{
                      flexShrink: 0,
                      width: "32px",
                      height: "32px",
                      background: "#4f46e5",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      fontSize: "18px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    title="Yeni cihaz türü ekle"
                  >
                    +
                  </button>
                </div>
                {errors.deviceTypeId ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errors.deviceTypeId.message}
                  </p>
                ) : null}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>
                  Marka <span className="text-destructive">*</span>
                </Label>
                <div
                  style={{
                    display: "flex",
                    gap: "8px",
                    alignItems: "center",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <Controller
                    name="brandId"
                    control={control}
                    render={({ field }) => (
                      <select
                        ref={brandRef}
                        id="form-brand"
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value)}
                        onKeyDown={(e) => handleEnterKey(e, modelRef)}
                        disabled={!deviceTypeId || brands.length === 0}
                        aria-invalid={!!errors.brandId}
                        className={nativeSelectClassName}
                      >
                        <option value="">
                          {!deviceTypeId
                            ? "Önce cihaz türü seçin"
                            : brands.length === 0
                              ? "Bu türde marka yok"
                              : "Marka seçin"}
                        </option>
                        {brands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    )}
                  />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDefinitionName("");
                      setShowAddBrand(true);
                    }}
                    disabled={!deviceTypeId}
                    style={{
                      flexShrink: 0,
                      width: "32px",
                      height: "32px",
                      background: deviceTypeId ? "#4f46e5" : "#e5e7eb",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      fontSize: "18px",
                      cursor: deviceTypeId ? "pointer" : "not-allowed",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    title="Yeni marka ekle"
                  >
                    +
                  </button>
                </div>
                {errors.brandId ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errors.brandId.message}
                  </p>
                ) : null}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>
                  Model <span className="text-destructive">*</span>
                </Label>
                <div
                  style={{
                    display: "flex",
                    gap: "8px",
                    alignItems: "center",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <Controller
                    name="deviceModelId"
                    control={control}
                    render={({ field }) => (
                      <select
                        ref={modelRef}
                        id="form-model"
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value)}
                        onKeyDown={(e) => handleEnterKey(e, serialNoRef)}
                        disabled={!brandId || models.length === 0}
                        aria-invalid={!!errors.deviceModelId}
                        className={nativeSelectClassName}
                      >
                        <option value="">
                          {!brandId
                            ? "Önce marka seçin"
                            : models.length === 0
                              ? "Bu markada model yok"
                              : "Model seçin"}
                        </option>
                        {models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    )}
                  />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDefinitionName("");
                      setShowAddModel(true);
                    }}
                    disabled={!brandId}
                    style={{
                      flexShrink: 0,
                      width: "32px",
                      height: "32px",
                      background: brandId ? "#4f46e5" : "#e5e7eb",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      fontSize: "18px",
                      cursor: brandId ? "pointer" : "not-allowed",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    title="Yeni model ekle"
                  >
                    +
                  </button>
                </div>
                {errors.deviceModelId ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errors.deviceModelId.message}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="serialNo">Seri no</Label>
              <Controller
                name="serialNo"
                control={control}
                render={({ field }) => (
                  <Input
                    id="serialNo"
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    disabled={noSerialNo}
                    aria-invalid={!!errors.serialNo}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    onKeyDown={(e) => handleEnterKey(e, complaintRef)}
                    ref={(el) => {
                      field.ref(el);
                      serialNoRef.current = el as HTMLInputElement | null;
                    }}
                  />
                )}
              />
              {errors.serialNo ? (
                <p className="text-sm text-destructive" role="alert">
                  {errors.serialNo.message}
                </p>
              ) : null}
            </div>
            <Controller
              name="noSerialNo"
              control={control}
              render={({ field }) => (
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={(c) => {
                      const on = c === true;
                      field.onChange(on);
                      if (on) setValue("serialNo", "");
                    }}
                  />
                  <span className="text-sm font-medium">
                    Seri numarası yok
                  </span>
                </label>
              )}
            />
          </CardContent>
            </Card>

            <Card className="border-slate-200/80 bg-white shadow-sm">
          <CardHeader>
            <CardTitle>Garanti bilgisi</CardTitle>
          </CardHeader>
          <CardContent>
            <Controller
              name="warrantyStatus"
              control={control}
              render={({ field }) => (
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Garanti durumu"
                >
                  {(["guaranteed", "no_warranty"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => field.onChange(value)}
                      className={cn(
                        "rounded-md border px-4 py-2 text-sm font-medium transition-colors",
                        field.value === value
                          ? value === "guaranteed"
                            ? "border-green-600 bg-green-600 text-white"
                            : "border-red-600 bg-red-600 text-white"
                          : "border-gray-300 bg-white text-gray-600",
                      )}
                    >
                      {value === "guaranteed" ? "Garantili" : "Garantisiz"}
                    </button>
                  ))}
                </div>
              )}
            />
            {errors.warrantyStatus ? (
              <p className="mt-2 text-sm text-destructive" role="alert">
                {errors.warrantyStatus.message}
              </p>
            ) : null}
          </CardContent>
            </Card>

            <Card className="border-slate-200/80 bg-white shadow-sm">
          <CardHeader>
            <CardTitle>Genel durum</CardTitle>
          </CardHeader>
          <CardContent>
            <Controller
              name="isTampered"
              control={control}
              render={({ field }) => (
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Genel durum"
                >
                  <button
                    type="button"
                    onClick={() => field.onChange(false)}
                    className={cn(
                      "rounded-md border px-4 py-2 text-sm font-medium transition-colors",
                      !field.value
                        ? "border-green-600 bg-green-600 text-white"
                        : "border-gray-300 bg-white text-gray-600",
                    )}
                  >
                    Kurcalanmamış
                  </button>
                  <button
                    type="button"
                    onClick={() => field.onChange(true)}
                    className={cn(
                      "rounded-md border px-4 py-2 text-sm font-medium transition-colors",
                      field.value
                        ? "border-red-600 bg-red-600 text-white"
                        : "border-gray-300 bg-white text-gray-600",
                    )}
                  >
                    Kurcalanmış
                  </button>
                </div>
              )}
            />
          </CardContent>
            </Card>

            <Card className="border-slate-200/80 bg-white shadow-sm">
          <CardHeader>
            <CardTitle>Arıza ve notlar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="complaint">Şikayet / arıza bilgisi</Label>
              <Controller
                name="complaint"
                control={control}
                render={({ field }) => (
                  <Textarea
                    id="complaint"
                    name={field.name}
                    rows={3}
                    placeholder="Müşterinin bildirdiği arıza veya şikayet..."
                    autoComplete="off"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    onKeyDown={(e) => handleEnterKey(e, accessoriesRef)}
                    ref={(el) => {
                      field.ref(el);
                      complaintRef.current = el;
                    }}
                  />
                )}
              />
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => sesliYazBasla("complaint")}
                  disabled={dinleniyorKayit !== null || sesliKayitLoading}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "6px 12px",
                    borderRadius: "8px",
                    border: "none",
                    background:
                      dinleniyorKayit === "complaint" ? "#dc2626" : "#6b7280",
                    color: "white",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {dinleniyorKayit === "complaint"
                    ? "🔴 Dinleniyor..."
                    : sesliKayitLoading
                      ? "⏳"
                      : "🎤 Sesli Yaz"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleArizaTeshis()}
                disabled={teshisLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "6px 14px",
                  background: teshisLoading
                    ? "#e5e7eb"
                    : "linear-gradient(135deg, #4f46e5, #7c3aed)",
                  color: teshisLoading ? "#9ca3af" : "white",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: teshisLoading ? "wait" : "pointer",
                }}
              >
                {teshisLoading ? (
                  <>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="animate-spin"
                    >
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                    </svg>
                    Teşhis yapılıyor...
                  </>
                ) : (
                  <>🔍 AI ile Arıza Teşhisi Yap</>
                )}
              </button>

              {teshisSonuc ? (
                <div
                  style={{
                    marginTop: "8px",
                    background: "linear-gradient(135deg, #eff6ff, #f5f3ff)",
                    border: "1px solid #c7d2fe",
                    borderRadius: "10px",
                    padding: "14px 16px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      marginBottom: "8px",
                    }}
                  >
                    <span style={{ fontSize: "14px" }}>🤖</span>
                    <p
                      style={{
                        fontSize: "12px",
                        fontWeight: 700,
                        color: "#4f46e5",
                        margin: 0,
                      }}
                    >
                      AI Arıza Teşhisi
                    </p>
                    <button
                      type="button"
                      onClick={() => setTeshisSonuc(null)}
                      style={{
                        marginLeft: "auto",
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "#9ca3af",
                        fontSize: "16px",
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </div>
                  <div
                    style={{
                      fontSize: "12px",
                      color: "#374151",
                      lineHeight: "1.7",
                    }}
                  >
                    {teshisSonuc.split("\n").map((line, i) => {
                      const trimmed = line.trim();
                      if (!trimmed) return null;
                      const inner = trimmed.replace(/^[\*\-]\s*/, "");
                      const isBullet = /^[\*\-]/.test(trimmed);
                      const isHeader = trimmed.endsWith(":") && !isBullet;
                      return (
                        <p
                          key={i}
                          style={{
                            margin: isHeader ? "8px 0 2px 0" : "2px 0 2px 12px",
                            fontWeight: isHeader ? 700 : 400,
                            color: isHeader ? "#4f46e5" : "#374151",
                            display: "flex",
                            alignItems: "flex-start",
                            gap: "6px",
                          }}
                        >
                          {isBullet ? (
                            <span
                              style={{
                                color: "#4f46e5",
                                flexShrink: 0,
                                marginTop: "1px",
                              }}
                            >
                              •
                            </span>
                          ) : null}
                          <span style={{ minWidth: 0 }}>
                            {renderAiTeshisInline(inner)}
                          </span>
                        </p>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="accessories">Cihazla gelen aksesuarlar</Label>
              <Controller
                name="accessories"
                control={control}
                render={({ field }) => (
                  <Textarea
                    id="accessories"
                    name={field.name}
                    rows={2}
                    placeholder="Cihazla birlikte gelen aksesuarlar..."
                    autoComplete="off"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    onKeyDown={(e) => handleEnterKey(e, physicalDamageRef)}
                    ref={(el) => {
                      field.ref(el);
                      accessoriesRef.current = el;
                    }}
                  />
                )}
              />
              <button
                type="button"
                onClick={() => sesliYazBasla("accessories")}
                disabled={dinleniyorKayit !== null || sesliKayitLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "6px 12px",
                  borderRadius: "8px",
                  border: "none",
                  background:
                    dinleniyorKayit === "accessories" ? "#dc2626" : "#6b7280",
                  color: "white",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {dinleniyorKayit === "accessories"
                  ? "🔴 Dinleniyor..."
                  : sesliKayitLoading
                    ? "⏳"
                    : "🎤 Sesli Yaz"}
              </button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="physicalDamage">Fiziksel hasar / dış görünüm</Label>
              <Controller
                name="physicalDamage"
                control={control}
                render={({ field }) => (
                  <Textarea
                    id="physicalDamage"
                    name={field.name}
                    rows={2}
                    placeholder="Fiziksel hasar veya dış görünüm notları..."
                    autoComplete="off"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    onKeyDown={(e) => handleEnterKey(e, submitRef)}
                    ref={(el) => {
                      field.ref(el);
                      physicalDamageRef.current = el;
                    }}
                  />
                )}
              />
              <button
                type="button"
                onClick={() => sesliYazBasla("physicalDamage")}
                disabled={dinleniyorKayit !== null || sesliKayitLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "6px 12px",
                  borderRadius: "8px",
                  border: "none",
                  background:
                    dinleniyorKayit === "physicalDamage" ? "#dc2626" : "#6b7280",
                  color: "white",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {dinleniyorKayit === "physicalDamage"
                  ? "🔴 Dinleniyor..."
                  : sesliKayitLoading
                    ? "⏳"
                    : "🎤 Sesli Yaz"}
              </button>
            </div>
          </CardContent>
            </Card>

            <Card className="border-slate-200/80 bg-white shadow-sm">
              <CardHeader>
                <CardTitle>Fiyat bilgisi</CardTitle>
                <CardDescription>
                  Müşteriye bildirilen tahmini tutar
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Label htmlFor="estimatedPrice">Tahmini fiyat</Label>
                <div className="relative">
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500"
                    aria-hidden
                  >
                    ₺
                  </span>
                  <Input
                    id="estimatedPrice"
                    type="number"
                    min={0}
                    step="0.01"
                    autoComplete="off"
                    placeholder="0,00"
                    aria-invalid={!!errors.estimatedPrice}
                    className="pl-8"
                    {...register("estimatedPrice")}
                  />
                </div>
                {errors.estimatedPrice ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errors.estimatedPrice.message}
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={() => void handleFiyatOnerisi()}
                  disabled={fiyatOnerisiLoading}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "7px 14px",
                    borderRadius: "8px",
                    border: "none",
                    background: fiyatOnerisiLoading
                      ? "#e5e7eb"
                      : "linear-gradient(135deg, #4f46e5, #7c3aed)",
                    color: fiyatOnerisiLoading ? "#9ca3af" : "white",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: fiyatOnerisiLoading ? "wait" : "pointer",
                  }}
                >
                  {fiyatOnerisiLoading
                    ? "⏳ Hesaplanıyor..."
                    : "💰 AI Fiyat Önerisi Al"}
                </button>

                <p style={{ fontSize: "11px", color: "#9ca3af", lineHeight: "1.5" }}>
                  💡 Fiyat önerisi yalnızca bu dükkanın geçmiş servis kayıtlarına dayanır.
                  Ne kadar çok kayıt girilirse tahminler o kadar isabetli olur. Kesin fiyat
                  olarak değil, başlangıç noktası olarak kullanın.
                </p>

                {fiyatOnerisi ? (
                  <div
                    style={{
                      background: "linear-gradient(135deg, #f0fdf4, #f5f3ff)",
                      border: "1px solid #86efac",
                      borderRadius: "10px",
                      padding: "14px 16px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        marginBottom: "10px",
                      }}
                    >
                      <span style={{ fontSize: "14px" }}>🤖</span>
                      <p
                        style={{
                          fontSize: "12px",
                          fontWeight: 700,
                          color: "#4f46e5",
                          margin: 0,
                        }}
                      >
                        AI Fiyat Önerisi
                      </p>
                      {fiyatOnerisi.gecmisKayitSayisi > 0 ? (
                        <span
                          style={{
                            fontSize: "10px",
                            background: "#dcfce7",
                            color: "#16a34a",
                            padding: "2px 6px",
                            borderRadius: "10px",
                            marginLeft: "auto",
                          }}
                        >
                          {fiyatOnerisi.gecmisKayitSayisi} geçmiş kayıt
                        </span>
                      ) : null}
                      {fiyatOnerisi.benzerlikTuru ? (
                        <span
                          style={{
                            fontSize: "10px",
                            background:
                              fiyatOnerisi.benzerlikTuru === "arıza"
                                ? "#eff6ff"
                                : "#fef9c3",
                            color:
                              fiyatOnerisi.benzerlikTuru === "arıza"
                                ? "#1d4ed8"
                                : "#854d0e",
                            padding: "2px 6px",
                            borderRadius: "10px",
                          }}
                        >
                          {fiyatOnerisi.benzerlikTuru === "arıza"
                            ? "🎯 Arıza bazlı"
                            : "📱 Cihaz bazlı"}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setFiyatOnerisi(null)}
                        style={{
                          marginLeft:
                            fiyatOnerisi.gecmisKayitSayisi > 0 ? "0" : "auto",
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "#9ca3af",
                          fontSize: "16px",
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </div>

                    {fiyatOnerisi.minFiyat != null &&
                    fiyatOnerisi.maxFiyat != null ? (
                      <div
                        style={{
                          display: "flex",
                          gap: "8px",
                          marginBottom: "10px",
                        }}
                      >
                        <div
                          style={{
                            flex: 1,
                            textAlign: "center",
                            background: "white",
                            borderRadius: "8px",
                            padding: "8px",
                          }}
                        >
                          <p
                            style={{
                              fontSize: "10px",
                              color: "#6b7280",
                              margin: "0 0 2px 0",
                            }}
                          >
                            Min
                          </p>
                          <p
                            style={{
                              fontSize: "16px",
                              fontWeight: 700,
                              color: "#111827",
                              margin: 0,
                            }}
                          >
                            {fiyatOnerisi.minFiyat}₺
                          </p>
                        </div>
                        <div
                          style={{
                            flex: 1,
                            textAlign: "center",
                            background: "#4f46e5",
                            borderRadius: "8px",
                            padding: "8px",
                          }}
                        >
                          <p
                            style={{
                              fontSize: "10px",
                              color: "rgba(255,255,255,0.8)",
                              margin: "0 0 2px 0",
                            }}
                          >
                            Ortalama
                          </p>
                          <p
                            style={{
                              fontSize: "16px",
                              fontWeight: 700,
                              color: "white",
                              margin: 0,
                            }}
                          >
                            {fiyatOnerisi.ortFiyat}₺
                          </p>
                        </div>
                        <div
                          style={{
                            flex: 1,
                            textAlign: "center",
                            background: "white",
                            borderRadius: "8px",
                            padding: "8px",
                          }}
                        >
                          <p
                            style={{
                              fontSize: "10px",
                              color: "#6b7280",
                              margin: "0 0 2px 0",
                            }}
                          >
                            Max
                          </p>
                          <p
                            style={{
                              fontSize: "16px",
                              fontWeight: 700,
                              color: "#111827",
                              margin: 0,
                            }}
                          >
                            {fiyatOnerisi.maxFiyat}₺
                          </p>
                        </div>
                      </div>
                    ) : null}

                    <p
                      style={{
                        fontSize: "11px",
                        color: "#6b7280",
                        lineHeight: "1.5",
                        margin: "0 0 10px 0",
                      }}
                    >
                      {fiyatOnerisi.text
                        .replace(/TAHMİNİ FİYAT:.*?\n?/i, "")
                        .replace(/GEREKÇE:\s*/i, "")
                        .trim()}
                    </p>

                    {fiyatOnerisi.ortFiyat != null ? (
                      <button
                        type="button"
                        onClick={() => {
                          setValue(
                            "estimatedPrice",
                            String(fiyatOnerisi.ortFiyat),
                            { shouldDirty: true },
                          );
                          setFiyatOnerisi(null);
                          toast.success("Tahmini fiyat güncellendi");
                        }}
                        style={{
                          width: "100%",
                          padding: "7px",
                          background: "#16a34a",
                          color: "white",
                          border: "none",
                          borderRadius: "8px",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Ortalama Fiyatı Uygula ({fiyatOnerisi.ortFiyat}₺)
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button
                ref={submitRef}
                type="submit"
                size="lg"
                disabled={isSubmitting || !canCreateRecord}
              >
                {isSubmitting ? "Kaydediliyor…" : "Kaydet"}
              </Button>
            </div>
          </div>

          <div className="w-full shrink-0 lg:w-96">
            {customerPanelOpen ? (
              <aside className="sticky top-4 rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4">
                  <h3 className="text-sm font-medium text-slate-900">Geçmiş Kayıtlar</h3>
                </div>
                <div className="max-h-[600px] overflow-y-auto">
                  {customerLoading ? (
                    <div className="flex items-center gap-2 px-4 py-4 text-sm text-slate-600">
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Aranıyor...
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {customerResults.map((customer) => (
                        <div key={customer.id} className="p-3">
                          <div className="mb-2">
                            <p className="font-semibold text-slate-900">{customer.name}</p>
                            <p className="text-sm text-slate-500">
                              {customer.phone ?? "Telefon yok"}
                            </p>
                          </div>
                          <div className="space-y-1.5">
                            {customer.orders.map((order) => (
                              <div
                                key={order.id}
                                className="rounded-md px-2 py-2 transition-colors hover:bg-slate-50"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm text-slate-700">
                                    {order.orderNumber ?? "—"} | {orderSummary(order)}
                                  </p>
                                  <button
                                    type="button"
                                    className="text-sm font-medium text-primary hover:underline"
                                    onClick={() => setPendingSelection({ customer, order })}
                                  >
                                    Seç
                                  </button>
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500">
                                  Seri: {order.serialNo ?? "Yok"}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                      {bayiSuggestions.length > 0 ? (
                        <div className="p-3">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Bayi Önerileri
                          </p>
                          <div className="space-y-1.5">
                            {bayiSuggestions.map((bayi) => (
                              <button
                                key={bayi.id}
                                type="button"
                                className="flex w-full items-start justify-between rounded-md px-2 py-2 text-left transition-colors hover:bg-slate-50"
                                onClick={() => applyBayiToForm(bayi)}
                              >
                                <div>
                                  <p className="text-sm font-medium text-slate-900">
                                    {bayi.yetkiliKisi}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {bayi.firmaAdi} · {bayi.phone}
                                  </p>
                                </div>
                                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                                  Bayi
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </aside>
            ) : null}
          </div>
        </div>
      </form>

      {mevcutMusteriModal && (
        <Dialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setMevcutMusteriModal(null);
          }}
        >
          <DialogContent>
            <DialogTitle>Mevcut Müşteri Bulundu</DialogTitle>
            <DialogDescription>
              Bu telefon numarasıyla kayıtlı bir müşteri var:
            </DialogDescription>
            <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "12px", marginTop: "8px" }}>
              <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 4px 0" }}>Kayıtlı isim:</p>
              <p style={{ fontSize: "15px", fontWeight: 700, color: "#111827", margin: 0 }}>{mevcutMusteriModal.mevcutAd}</p>
            </div>
            <p style={{ fontSize: "13px", color: "#6b7280", margin: "8px 0" }}>
              Girdiğiniz isim: <strong>{mevcutMusteriModal.yeniAd}</strong>
            </p>
            <p style={{ fontSize: "13px", color: "#374151" }}>Ne yapmak istersiniz?</p>
            <DialogFooter style={{ flexDirection: "column", gap: "8px" }}>
              <button
                onClick={() => mevcutMusteriModal.onConfirm(false)}
                style={{
                  width: "100%",
                  padding: "10px",
                  background: "#111827",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Mevcut müşteriyi kullan ({mevcutMusteriModal.mevcutAd})
              </button>
              <button
                type="button"
                onClick={() => mevcutMusteriModal.onConfirm(true)}
                style={{
                  width: "100%",
                  padding: "10px",
                  background: "white",
                  color: "#374151",
                  border: "1px solid #d1d5db",
                  borderRadius: "8px",
                  fontSize: "14px",
                  cursor: "pointer",
                }}
              >
                Yeni müşteri olarak kaydet ({mevcutMusteriModal.yeniAd})
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <AlertDialog open={pendingSelection !== null} onOpenChange={(open) => !open && setPendingSelection(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ne aktarılsın?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingSelection ? (
                <>
                  <span className="block font-medium text-slate-800">
                    {pendingSelection.customer.name}
                  </span>
                  <span className="block">
                    {orderSummary(pendingSelection.order)}
                  </span>
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <button
              type="button"
              className="w-full rounded-lg border border-slate-200 px-3 py-3 text-left hover:bg-slate-50"
              onClick={() => {
                if (!pendingSelection) return;
                applyOnlyCustomer(pendingSelection.customer);
                setPendingSelection(null);
              }}
            >
              <p className="font-medium text-slate-900">Sadece Müşteri Bilgileri</p>
              <p className="text-sm text-slate-600">İsim ve telefon aktarılır</p>
            </button>
            <button
              type="button"
              className="w-full rounded-lg border border-slate-200 px-3 py-3 text-left hover:bg-slate-50"
              onClick={() => {
                if (!pendingSelection) return;
                void applyOrderToForm(
                  pendingSelection.customer,
                  pendingSelection.order,
                );
                setPendingSelection(null);
              }}
            >
              <p className="font-medium text-slate-900">Müşteri + Cihaz Bilgileri</p>
              <p className="text-sm text-slate-600">
                İsim, telefon, cihaz türü, marka, model ve seri no aktarılır
              </p>
            </button>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>İptal</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={cariDialogOpen} onOpenChange={setCariDialogOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col gap-4 overflow-hidden">
          <DialogHeader className="shrink-0">
            <DialogTitle>Cari Seç</DialogTitle>
            <DialogDescription>Arayın veya listeden seçin.</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <Input
              className="shrink-0"
              placeholder="İsim, telefon veya vergi no ara..."
              value={cariSearch}
              onChange={(e) => setCariSearch(e.target.value)}
            />
            <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-slate-200">
              {cariLoading ? (
                <p className="px-3 py-3 text-sm text-slate-600">Yükleniyor...</p>
              ) : cariRows.length === 0 ? (
                <p className="px-3 py-3 text-sm text-slate-600">Sonuç bulunamadı</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {cariRows.map((cari) => (
                    <button
                      key={cari.id}
                      type="button"
                      className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50"
                      onClick={() => {
                        setValue("customerName", cari.name, { shouldDirty: true });
                        setValue("phone", normalizePhoneForInput(cari.phone), { shouldDirty: true });
                        setSelectedCariId(cari.id);
                        setSelectedCariName(cari.name);
                        setCariDialogOpen(false);
                        toast.success(`Cari seçildi: ${cari.name}`);
                      }}
                    >
                      <div>
                        <p className="font-medium text-slate-900">{cari.name}</p>
                        <p className="text-xs text-slate-500">{cari.phone ?? "Telefon yok"}</p>
                      </div>
                      <span className="text-xs text-slate-500">{cari.taxOrTcNo ?? "—"}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={bayiDialogOpen} onOpenChange={setBayiDialogOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col gap-4 overflow-hidden">
          <DialogHeader className="shrink-0">
            <DialogTitle>Bayi Seç</DialogTitle>
            <DialogDescription>Bayi arayın veya yeni bayi ekleyin.</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <Input
              className="shrink-0"
              placeholder="Firma adı, yetkili veya vergi no ara..."
              value={bayiSearch}
              onChange={(e) => setBayiSearch(e.target.value)}
            />
            <div className="flex shrink-0 justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowInlineBayiForm((v) => !v)}
              >
                Yeni Bayi Ekle
              </Button>
            </div>
            {showInlineBayiForm ? (
              <div className="shrink-0 space-y-2 rounded-md border border-slate-200 p-3">
                <Input
                  placeholder="Firma Adı"
                  value={inlineBayiForm.firmaAdi}
                  onChange={(e) => setInlineBayiForm((p) => ({ ...p, firmaAdi: e.target.value }))}
                />
                <Input
                  placeholder="Yetkili Kişi"
                  value={inlineBayiForm.yetkiliKisi}
                  onChange={(e) => setInlineBayiForm((p) => ({ ...p, yetkiliKisi: e.target.value }))}
                />
                <TrPhoneInput
                  value={inlineBayiForm.phone}
                  onValueChange={(v) => setInlineBayiForm((p) => ({ ...p, phone: v }))}
                />
                <Input
                  placeholder="Vergi Dairesi (opsiyonel)"
                  value={inlineBayiForm.vergiDairesi}
                  onChange={(e) => setInlineBayiForm((p) => ({ ...p, vergiDairesi: e.target.value }))}
                />
                <Input
                  placeholder="TC/Vergi No"
                  value={inlineBayiForm.tcVergiNo}
                  onChange={(e) => setInlineBayiForm((p) => ({ ...p, tcVergiNo: e.target.value }))}
                />
                <div style={{ marginBottom: "10px" }}>
                  <label
                    style={{
                      fontSize: "12px",
                      color: "#666",
                      marginBottom: "4px",
                      display: "block",
                    }}
                  >
                    Bayi Grubu
                  </label>
                  <select
                    value={inlineBayiForm.grup ?? ""}
                    onChange={(e) =>
                      setInlineBayiForm((p) => ({
                        ...p,
                        grup: e.target.value || null,
                      }))
                    }
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "6px",
                      fontSize: "13px",
                    }}
                  >
                    <option value="">Grup Yok</option>
                    <option value="grup1">Grup 1 (%10 İskonto)</option>
                    <option value="grup2">Grup 2 (%20 İskonto)</option>
                  </select>
                </div>
                <div className="flex justify-end">
                  <Button type="button" size="sm" onClick={() => void createInlineBayi()} disabled={inlineBayiSaving}>
                    {inlineBayiSaving ? "Kaydediliyor..." : "Kaydet"}
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-slate-200">
              {bayiLoading ? (
                <p className="px-3 py-3 text-sm text-slate-600">Yükleniyor...</p>
              ) : bayiRows.length === 0 ? (
                <p className="px-3 py-3 text-sm text-slate-600">Sonuç bulunamadı</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {bayiRows.map((bayi) => (
                    <button
                      key={bayi.id}
                      type="button"
                      className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50"
                      onClick={() => {
                        setValue("customerName", bayi.firmaAdi, { shouldDirty: true });
                        setValue("phone", normalizePhoneForInput(bayi.phone), {
                          shouldDirty: true,
                        });
                        setSelectedBayiId(bayi.id);
                        setSelectedBayiName(bayi.firmaAdi);
                        setBayiDialogOpen(false);
                        toast.success(`Bayi seçildi: ${bayi.firmaAdi}`);
                      }}
                    >
                      <div>
                        <p className="font-medium text-slate-900">{bayi.firmaAdi}</p>
                        <p className="text-xs text-slate-500">
                          {bayi.yetkiliKisi} · {bayi.phone}
                        </p>
                      </div>
                      <span className="text-xs text-slate-500">{bayi.bayiCode}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {(showAddDeviceType || showAddBrand || showAddModel) && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "white",
              borderRadius: "12px",
              padding: "28px",
              width: "100%",
              maxWidth: "400px",
            }}
          >
            <h3
              style={{
                fontSize: "16px",
                fontWeight: 600,
                marginBottom: "16px",
              }}
            >
              {showAddDeviceType
                ? "Yeni Cihaz Türü"
                : showAddBrand
                  ? "Yeni Marka"
                  : "Yeni Model"}{" "}
              Ekle
            </h3>
            <input
              type="text"
              value={newDefinitionName}
              onChange={(e) => setNewDefinitionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (showAddDeviceType) void handleAddDeviceType();
                  else if (showAddBrand) void handleAddBrand();
                  else void handleAddModel();
                }
                if (e.key === "Escape") {
                  setShowAddDeviceType(false);
                  setShowAddBrand(false);
                  setShowAddModel(false);
                }
              }}
              placeholder="İsim girin..."
              autoFocus
              style={{
                width: "100%",
                padding: "10px 12px",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                fontSize: "14px",
                outline: "none",
                boxSizing: "border-box",
                marginBottom: "16px",
              }}
            />
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={() => {
                  if (showAddDeviceType) void handleAddDeviceType();
                  else if (showAddBrand) void handleAddBrand();
                  else void handleAddModel();
                }}
                disabled={savingDefinition || !newDefinitionName.trim()}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#4f46e5",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "14px",
                  cursor: "pointer",
                }}
              >
                {savingDefinition ? "Kaydediliyor..." : "Ekle"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddDeviceType(false);
                  setShowAddBrand(false);
                  setShowAddModel(false);
                  setNewDefinitionName("");
                }}
                style={{
                  padding: "10px 16px",
                  background: "white",
                  color: "#374151",
                  border: "1px solid #d1d5db",
                  borderRadius: "8px",
                  fontSize: "14px",
                  cursor: "pointer",
                }}
              >
                İptal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type WaPostCreateDialog =
  | {
      kind: "service";
      id: string;
      orderNumber: string;
      customerName: string;
      customerPhone: string;
      serialNo: string | null;
      deviceModel: string;
      brand: string;
      deviceName: string;
      deviceTypeName?: string | null;
      complaint?: string | null;
    }
  | ({ kind: "secondhand" } & SecondHandRegisterInfo);

function CihazKayitRoot() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const modeParam = searchParams.get("mode");
  const [mode, setMode] = useState<"service" | "secondhand">(() =>
    modeParam === "secondhand" ? "secondhand" : "service",
  );
  const [waShopReady, setWaShopReady] = useState(false);
  const [createdWa, setCreatedWa] = useState<WaPostCreateDialog | null>(null);
  const [createdSecondHandId, setCreatedSecondHandId] = useState<string | null>(null);
  const [waSending, setWaSending] = useState(false);
  const [lastCreatedServiceId, setLastCreatedServiceId] = useState("");
  const [personelWaDialog, setPersonelWaDialog] = useState<{
    personnelName: string;
    personnelPhone: string;
    shopId: string;
    message: string;
  } | null>(null);
  const [personelWaSending, setPersonelWaSending] = useState(false);

  useEffect(() => {
    setMode(modeParam === "secondhand" ? "secondhand" : "service");
  }, [modeParam]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/shop")
      .then((r) => r.json())
      .then(() => {
        if (cancelled) return;
      })
      .catch(() => {});
    // Baileys session durumunu kontrol et
    void fetch("/api/baileys/status")
      .then((r) => r.json())
      .then((b: { connected?: boolean }) => {
        if (cancelled) return;
        setWaShopReady(b.connected === true);
      })
      .catch(() => {
        if (!cancelled) setWaShopReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function setModeNav(next: "service" | "secondhand") {
    setMode(next);
    if (next === "secondhand") {
      router.replace("/cihaz-kayit?mode=secondhand", { scroll: false });
    } else {
      router.replace("/cihaz-kayit", { scroll: false });
    }
  }

  const waPhoneOk =
    createdWa &&
    (createdWa.kind === "service"
      ? (createdWa.customerPhone ?? "").replace(/\D/g, "").length >= 10
      : (createdWa.sellerPhone ?? "").replace(/\D/g, "").length >= 10);

  const canSendCreatedWa = Boolean(waShopReady && waPhoneOk);

  function navigateToService(serviceId: string) {
    setCreatedWa(null);
    router.push(`/servis-detay/${encodeURIComponent(serviceId)}`);
  }

  async function maybeOpenPersonelWaDialog(serviceId: string) {
    const isAtamaMod = sessionStorage.getItem("isAtamaModuAktif");
    if (isAtamaMod !== "true" || !createdWa || createdWa.kind !== "service") {
      navigateToService(serviceId);
      return;
    }

    const atananId = (window as unknown as Record<string, unknown>)._isAtananPersonelId as string;
    if (!atananId) {
      navigateToService(serviceId);
      return;
    }

    try {
      const res = await fetch("/api/personnel");
      const personeller = (await res.json()) as {
        id: string;
        name: string;
        phone: string | null;
      }[];
      const personel = personeller.find((p) => p.id === atananId);
      if (!personel?.phone) {
        navigateToService(serviceId);
        return;
      }

      let phone = personel.phone.replace(/\D/g, "");
      if (phone.startsWith("0")) phone = "90" + phone.slice(1);
      else if (!phone.startsWith("90")) phone = "90" + phone;

      const cihazBilgisi = [createdWa.deviceTypeName, createdWa.brand, createdWa.deviceModel]
        .filter(Boolean)
        .join(" / ");

      const message = `🔧 Yeni İş Emri\n\nKayıt No: ${createdWa.orderNumber ?? ""}\nMüşteri: ${createdWa.customerName}${cihazBilgisi ? `\nCihaz: ${cihazBilgisi}` : ""}${createdWa.complaint ? `\nArıza: ${createdWa.complaint}` : ""}\n\nBu cihaz size atandı.`;

      setPersonelWaDialog({
        personnelName: personel.name,
        personnelPhone: phone,
        shopId: "",
        message,
      });
      setCreatedWa(null);
    } catch {
      navigateToService(serviceId);
    }
  }

  async function sendCreatedWhatsApp() {
    if (!createdWa) return;
    setWaSending(true);
    try {
      if (createdWa.kind === "service") {
        const serviceId = createdWa.id;
        await sendWhatsApp(
          createdWa.customerPhone,
          WA_TEMPLATES.in_service.name,
          WA_TEMPLATES.in_service.getParams({
            id: createdWa.id,
            orderNumber: createdWa.orderNumber,
            customer: { name: createdWa.customerName },
            serialNo: createdWa.serialNo,
            deviceModel: createdWa.deviceModel
              ? { name: createdWa.deviceModel }
              : null,
            brand: createdWa.brand ? { name: createdWa.brand } : null,
          }),
        );
        toast.success("WhatsApp mesajı gönderildi!");
        await maybeOpenPersonelWaDialog(serviceId);
      } else {
        await sendWhatsApp(
          createdWa.sellerPhone,
          WA_SECOND_HAND_PURCHASE.name,
          WA_SECOND_HAND_PURCHASE.getParams(
            createdWa.sellerName,
            createdWa.deviceName,
            formatPriceForWa(createdWa.purchasePrice),
          ),
        );
        toast.success("WhatsApp mesajı gönderildi!");
        setCreatedWa(null);
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "WhatsApp mesajı gönderilemedi",
      );
    } finally {
      setWaSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div
        style={{
          display: "flex",
          gap: "8px",
          marginBottom: "24px",
        }}
      >
        <button
          type="button"
          onClick={() => setModeNav("service")}
          style={{
            padding: "10px 20px",
            borderRadius: "8px",
            border: "2px solid",
            borderColor: mode === "service" ? "#111" : "#e5e7eb",
            background: mode === "service" ? "#111" : "white",
            color: mode === "service" ? "white" : "#374151",
            fontWeight: "500",
            cursor: "pointer",
          }}
        >
          🔧 Servis kaydı
        </button>
        <button
          type="button"
          onClick={() => setModeNav("secondhand")}
          style={{
            padding: "10px 20px",
            borderRadius: "8px",
            border: "2px solid",
            borderColor: mode === "secondhand" ? "#7c3aed" : "#e5e7eb",
            background: mode === "secondhand" ? "#7c3aed" : "white",
            color: mode === "secondhand" ? "white" : "#374151",
            fontWeight: "500",
            cursor: "pointer",
          }}
        >
          📱 İkinci el alım
        </button>
      </div>
      {mode === "service" ? (
        <CihazKayitServiceInner
          onServiceOrderCreated={(info) => {
            setLastCreatedServiceId(info.id);
            setCreatedWa({
              kind: "service",
              ...info,
            });
          }}
        />
      ) : (
        <SecondHandDeviceForm
          onRegistered={(info) => {
            setCreatedWa({ kind: "secondhand", ...info });
            fetch(`/api/second-hand?search=${info.deviceCode}`)
              .then(r => r.json())
              .then(data => {
                if (data?.items?.[0]?.id) setCreatedSecondHandId(data.items[0].id);
              })
              .catch(() => {});
          }}
        />
      )}

      <Dialog
        open={createdWa !== null}
        onOpenChange={(open) => {
          if (!open) setCreatedWa(null);
        }}
      >
        <DialogContent className="max-w-[400px] sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Kayıt Oluşturuldu!</DialogTitle>
            {createdWa?.kind === "service" ? (
              <DialogDescription>
                Müşteriye cihazın teslim alındığına dair WhatsApp mesajı göndermek
                ister misiniz?
              </DialogDescription>
            ) : (
              <DialogDescription>
                Satıcıya ikinci el alım bildirimi göndermek ister misiniz?
              </DialogDescription>
            )}
          </DialogHeader>
          {createdWa ? (
            <div className="space-y-4">
              {createdWa.kind === "service" ? (
                <div
                  className="rounded-lg px-3 py-2 text-[13px] text-slate-600"
                  style={{ background: "#f9fafb" }}
                >
                  {createdWa.customerName} — Servis Teslim Alındı
                </div>
              ) : null}
              <div className="space-y-2 text-sm">
                <p>
                  <span className="text-slate-500">Kayıt No:</span>{" "}
                  <span className="text-xl font-bold tabular-nums text-slate-900">
                    #
                    {createdWa.kind === "service"
                      ? createdWa.orderNumber
                      : createdWa.deviceCode}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">
                    {createdWa.kind === "service" ? "Müşteri" : "Satıcı"}:
                  </span>{" "}
                  <span className="font-medium text-slate-900">
                    {createdWa.kind === "service"
                      ? createdWa.customerName
                      : createdWa.sellerName}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">Cihaz:</span>{" "}
                  <span className="font-medium text-slate-900">
                    {createdWa.deviceName}
                  </span>
                </p>
                {!waShopReady ? (
                  <p className="text-xs text-amber-800">
                    WhatsApp bildirimi için Şirketim sayfasından entegrasyonu
                    tamamlayın.
                  </p>
                ) : !waPhoneOk ? (
                  <p className="text-xs text-amber-800">
                    Geçerli bir telefon yok; WhatsApp gönderilemez.
                  </p>
                ) : null}
              </div>
              <DialogFooter className="gap-2 sm:gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[13px] cursor-pointer disabled:opacity-50"
                  disabled={waSending}
                  onClick={() => {
                    if (createdWa.kind === "service") {
                      void maybeOpenPersonelWaDialog(createdWa.id);
                    } else {
                      if (createdSecondHandId) {
                        router.push(`/ikinci-el/${createdSecondHandId}`);
                        setCreatedSecondHandId(null);
                      }
                      setCreatedWa(null);
                    }
                  }}
                >
                  Hayır
                </button>
                <button
                  type="button"
                  disabled={!canSendCreatedWa || waSending}
                  title={
                    !waShopReady
                      ? "WhatsApp entegrasyonu kapalı"
                      : !waPhoneOk
                        ? "Telefon eksik"
                        : undefined
                  }
                  onClick={() => void sendCreatedWhatsApp()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border-0 px-5 py-2 text-[13px] font-medium text-white disabled:cursor-not-allowed"
                  style={{
                    background: !canSendCreatedWa ? "#9ca3af" : "#25D366",
                    opacity: waSending ? 0.85 : 1,
                  }}
                >
                  {waSending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <WhatsAppBrandIcon size={18} />
                  )}
                  Evet, Gönder
                </button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={personelWaDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPersonelWaDialog(null);
            router.push(`/servis-detay/${encodeURIComponent(lastCreatedServiceId)}`);
          }
        }}
      >
        <DialogContent>
          <DialogTitle>Personele Bildirim Gönder</DialogTitle>
          <DialogDescription>
            {personelWaDialog?.personnelName} adlı personele iş emri bildirimi göndermek ister misiniz?
          </DialogDescription>
          <DialogFooter>
            <button
              type="button"
              onClick={() => {
                setPersonelWaDialog(null);
                router.push(`/servis-detay/${encodeURIComponent(lastCreatedServiceId)}`);
              }}
              style={{ padding: "8px 16px", border: "1px solid #d1d5db", borderRadius: "8px", background: "white", cursor: "pointer", fontSize: "14px" }}
            >
              Hayır
            </button>
            <button
              type="button"
              disabled={personelWaSending}
              onClick={async () => {
                if (!personelWaDialog) return;
                setPersonelWaSending(true);
                try {
                  await fetch("/api/whatsapp/send", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      phone: personelWaDialog.personnelPhone,
                      templateName: "__custom__",
                      customMessage: personelWaDialog.message,
                    }),
                  });
                  toast.success("Personele bildirim gönderildi!");
                } catch {
                  toast.error("Bildirim gönderilemedi");
                } finally {
                  setPersonelWaSending(false);
                  setPersonelWaDialog(null);
                  router.push(`/servis-detay/${encodeURIComponent(lastCreatedServiceId)}`);
                }
              }}
              style={{ padding: "8px 16px", background: "#111827", color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontSize: "14px", fontWeight: 600 }}
            >
              {personelWaSending ? "Gönderiliyor..." : "Evet, Gönder"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function CihazKayitPage() {
  const [yetkiVar, setYetkiVar] = useState(true);

  useEffect(() => {
    const isAdmin = sessionStorage.getItem("activePersonnelIsAdmin");
    if (isAdmin === null || isAdmin === "true") return;
    const permsRaw = sessionStorage.getItem("activePersonnelPermissions");
    if (!permsRaw) {
      setYetkiVar(false);
      return;
    }
    try {
      const perms = JSON.parse(permsRaw) as Record<string, boolean>;
      setYetkiVar(!!perms.canViewCihazKayit);
    } catch {
      setYetkiVar(false);
    }
  }, []);

  if (!yetkiVar) return <YetkiYok />;

  return (
    <>
      <PageGuideModal
        pageKey="cihaz_kayit"
        icon="📋"
        title="Cihaz Kayıt"
        description="Müşteri cihazlarını sisteme kaydedin. Her kayıt için otomatik sıralı kayıt numarası oluşturulur, servis giriş fişi ve müşteri nüshası otomatik hazırlanır."
        tips={[
          "Müşteri telefon numarasını girin — WhatsApp bildirimleri ve Google Contacts entegrasyonu için gerekli",
          "Seri numarası varsa mutlaka girin — ileride arama ve garanti takibinde kolaylık sağlar",
          "Şikayet/arıza alanını doldurun — müşteri nüshasında ve otomatik WhatsApp mesajında görünür",
          "Kayıt tamamlandığında müşteriye otomatik WhatsApp mesajı gönderebilirsiniz",
          "Cihaz etiketi çıkartarak cihazın üzerine yapıştırabilirsiniz",
        ]}
      />
      <Suspense
        fallback={
          <div
            className="flex items-center justify-center gap-2 py-24 text-slate-600"
            role="status"
          >
            <Loader2 className="size-6 animate-spin" aria-hidden />
            <span>Yükleniyor…</span>
          </div>
        }
      >
        <CihazKayitRoot />
      </Suspense>
    </>
  );
}
