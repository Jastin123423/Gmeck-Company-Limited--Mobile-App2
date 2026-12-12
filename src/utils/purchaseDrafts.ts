// Local-only Purchase Drafts storage (never synced to cloud/database)

export const PURCHASE_DRAFTS_STORAGE_KEY = 'omnibiz_purchase_drafts_v1';
export const PURCHASE_DRAFTS_EVENT = 'omnibiz:purchase-drafts-updated';

export interface PurchaseDraftItem {
  productId: string;
  productName?: string;
  productSku?: string;
  productVariation?: string;
  unit?: string;
  quantity: number | string;
  unitCost: number | string;
  sellingPrice: number | string;
}

export interface PurchaseDraft {
  id: string;
  shopId: string;
  shopName?: string;
  businessLocationKey: string;
  destinationType: 'SHOP_FLOOR' | 'STORE';
  storeId: string;
  storeName?: string;
  purchaseDate: string;
  supplierName: string;
  supplierPhone: string;
  invoiceNumber: string;
  paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID';
  creditDueDate?: string;
  initialPaidAmount?: string;
  notes: string;
  items: PurchaseDraftItem[];
  createdByUserId?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export function loadPurchaseDrafts(): PurchaseDraft[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = localStorage.getItem(PURCHASE_DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((d: any) => d && typeof d === 'object' && typeof d.id === 'string' && d.id.trim())
      .map((d: any): PurchaseDraft => ({
        id: String(d.id),
        shopId: typeof d.shopId === 'string' ? d.shopId : '',
        shopName: typeof d.shopName === 'string' ? d.shopName : undefined,
        businessLocationKey:
          typeof d.businessLocationKey === 'string' ? d.businessLocationKey : '',
        destinationType: d.destinationType === 'STORE' ? 'STORE' : 'SHOP_FLOOR',
        storeId: typeof d.storeId === 'string' ? d.storeId : '',
        storeName: typeof d.storeName === 'string' ? d.storeName : undefined,
        purchaseDate: typeof d.purchaseDate === 'string' ? d.purchaseDate : '',
        supplierName: typeof d.supplierName === 'string' ? d.supplierName : '',
        supplierPhone: typeof d.supplierPhone === 'string' ? d.supplierPhone : '',
        invoiceNumber: typeof d.invoiceNumber === 'string' ? d.invoiceNumber : '',
        paymentStatus:
          d.paymentStatus === 'PARTIAL' || d.paymentStatus === 'UNPAID'
            ? d.paymentStatus
            : 'PAID',
        creditDueDate: typeof d.creditDueDate === 'string' ? d.creditDueDate : undefined,
        initialPaidAmount:
          typeof d.initialPaidAmount === 'string' ? d.initialPaidAmount : undefined,
        notes: typeof d.notes === 'string' ? d.notes : '',
        items: Array.isArray(d.items)
          ? d.items
              .filter((it: any) => it && typeof it.productId === 'string' && it.productId)
              .map((it: any) => ({
                productId: String(it.productId),
                productName: typeof it.productName === 'string' ? it.productName : undefined,
                productSku: typeof it.productSku === 'string' ? it.productSku : undefined,
                productVariation:
                  typeof it.productVariation === 'string' ? it.productVariation : undefined,
                unit: typeof it.unit === 'string' ? it.unit : undefined,
                quantity: it.quantity ?? '1',
                unitCost: it.unitCost ?? '',
                sellingPrice: it.sellingPrice ?? '',
              }))
          : [],
        createdByUserId:
          typeof d.createdByUserId === 'string' ? d.createdByUserId : undefined,
        createdByName: typeof d.createdByName === 'string' ? d.createdByName : undefined,
        createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
        updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
      }))
      .sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
  } catch {
    return [];
  }
}

export function persistPurchaseDrafts(drafts: PurchaseDraft[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    localStorage.setItem(PURCHASE_DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
    window.dispatchEvent(new CustomEvent(PURCHASE_DRAFTS_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertPurchaseDraft(draft: PurchaseDraft): PurchaseDraft[] {
  const existing = loadPurchaseDrafts();
  const next = [draft, ...existing.filter(d => d.id !== draft.id)].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  persistPurchaseDrafts(next);
  return next;
}

export function deletePurchaseDraft(draftId: string): PurchaseDraft[] {
  const existing = loadPurchaseDrafts();
  const next = existing.filter(d => d.id !== draftId);
  persistPurchaseDrafts(next);
  return next;
}

export function subscribePurchaseDrafts(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = () => listener();
  const onStorage = (e: StorageEvent) => {
    if (e.key === PURCHASE_DRAFTS_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener(PURCHASE_DRAFTS_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(PURCHASE_DRAFTS_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}
