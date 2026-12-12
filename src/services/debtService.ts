import { db } from '../db/storage';
import {
  DebtRecord,
  DebtSummary,
  DebtType,
  DebtStatus,
  DebtPayment,
  Purchase,
  User,
} from '../types';
import { generateUUID } from '../utils/crypto';
import { getShopAdminShopIds, isPlatformAdmin, isShopAdmin } from '../utils/permissions';

export interface SupplierPayableItem {
  id: string;
  debtId?: string;
  purchaseId?: string;
  purchaseNumber?: string;
  description: string;
  date: string;
  dueDate?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: DebtStatus;
  debt?: DebtRecord;
}

const LINKED_DEBT_PREFIXES = [
  'debt-purchase-',
  'debt_purchase_',
  'purchase-debt-',
  'purchase_debt_',
];

export class DebtService {
  /**
   * Determine if a user can access/manage a given debt record.
   * Platform Admin sees all; Shop Admin sees debts belonging to their managed shop(s);
   * Regular Seller sees only debts they created.
   */
  public static canUserAccessDebt(debt: DebtRecord, user?: User): boolean {
    if (!user) return true;
    if (isPlatformAdmin(user)) return true;

    if (isShopAdmin(user)) {
      const managedIds = getShopAdminShopIds(user);
      if (debt.shopId) {
        return managedIds.includes(debt.shopId);
      }
      if (debt.createdByUserId === user.id) return true;
      const creator = db.getUsers().find(u => u.id === debt.createdByUserId);
      return !!(creator && (creator.assignedShopIds || []).some(id => managedIds.includes(id)));
    }

    return debt.createdByUserId === user.id;
  }

  /**
   * Deterministic ID for a THEY_DEMAND debt linked to a specific Purchase Order
   */
  public static getPurchaseLinkedDebtId(purchaseId: string): string {
    return `debt-purchase-${purchaseId}`;
  }

  /**
   * Extract the linked purchaseId from a DebtRecord (supports both PC and mobile ID/note/PO conventions)
   */
  public static extractPurchaseIdFromDebt(debt: DebtRecord): string | null {
    if (!debt) return null;

    const explicitPid = (debt as any).purchaseId;
    if (typeof explicitPid === 'string' && explicitPid.trim()) {
      return explicitPid.trim();
    }

    const idStr = String(debt.id || '').trim();
    for (const prefix of LINKED_DEBT_PREFIXES) {
      if (idStr.startsWith(prefix) && idStr.length > prefix.length) {
        return idStr.slice(prefix.length);
      }
    }

    const combinedText = `${debt.notes || ''} ${debt.productDescription || ''}`;
    const tagMatch = combinedText.match(/\[(?:PURCHASE_ID|PURCHASE|PO_ID):([^\]]+)\]/i);
    if (tagMatch && tagMatch[1]?.trim()) {
      return tagMatch[1].trim();
    }

    // Fallback: match PO number in productDescription or notes against local purchases
    const poMatch = combinedText.match(/\b(PO-[A-Z0-9-]+)\b/i);
    if (poMatch && poMatch[1]) {
      const poNumber = poMatch[1].toUpperCase();
      const purchases = db.getPurchases();
      const matched = purchases.find(
        p =>
          (p.purchaseNumber || '').toUpperCase() === poNumber &&
          (!debt.shopId || !p.shopId || p.shopId === debt.shopId)
      );
      if (matched) return matched.id;
    }

    return null;
  }

  /**
   * Find an existing debt record linked to a purchase (checks all ID/tag/PO conventions)
   */
  public static findPurchaseLinkedDebt(purchaseId: string): DebtRecord | undefined {
    const rawDebts = db.getDebts();
    const primaryId = this.getPurchaseLinkedDebtId(purchaseId);
    const direct = rawDebts.find(
      d =>
        d.id === primaryId ||
        d.id === `debt_purchase_${purchaseId}` ||
        d.id === `purchase-debt-${purchaseId}` ||
        d.id === `purchase_debt_${purchaseId}`
    );
    if (direct) return direct;

    return rawDebts.find(
      d => d.type === 'THEY_DEMAND' && this.extractPurchaseIdFromDebt(d) === purchaseId
    );
  }

  /**
   * Helper to get local today date string (YYYY-MM-DD)
   */
  private static getTodayStr(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /**
   * Calculate effective status of a debt based on current local date & remaining balance
   */
  public static calculateStatus(debt: DebtRecord, todayStr: string = this.getTodayStr()): DebtStatus {
    if (debt.status === 'PAID') return 'PAID';
    if (debt.status === 'CANCELLED') return 'CANCELLED';
    if (debt.status === 'ARCHIVED') return 'ARCHIVED';

    const paidAmt = debt.paidAmount || 0;
    const remaining =
      debt.remainingAmount !== undefined
        ? debt.remainingAmount
        : Math.max(0, debt.amount - paidAmt);

    if (remaining <= 0) {
      return 'PAID';
    }

    if (paidAmt > 0) {
      if (debt.dueDate) {
        const due = debt.dueDate.slice(0, 10);
        if (due < todayStr) return 'OVERDUE';
        if (due === todayStr) return 'DUE_TODAY';
      }
      return 'PARTIALLY_PAID';
    }

    if (!debt.dueDate) {
      return 'PENDING';
    }

    const due = debt.dueDate.slice(0, 10);
    if (due < todayStr) {
      return 'OVERDUE';
    } else if (due === todayStr) {
      return 'DUE_TODAY';
    } else {
      return 'PENDING';
    }
  }

  /**
   * Calculate overdue days from due date to today
   */
  public static getOverdueDays(dueDate?: string, todayStr: string = this.getTodayStr()): number {
    if (!dueDate) return 0;
    const due = new Date(dueDate.slice(0, 10)).getTime();
    const today = new Date(todayStr).getTime();
    if (today <= due) return 0;
    const diffMs = today - due;
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }

  /**
   * Get all debts with user filtering
   */
  public static getAllDebts(currentUser?: User): DebtRecord[] {
    let rawDebts = db.getDebts();

    if (currentUser && !isPlatformAdmin(currentUser)) {
      rawDebts = rawDebts.filter(d => this.canUserAccessDebt(d, currentUser));
    }

    const todayStr = this.getTodayStr();

    return rawDebts.map(d => {
      const paidAmount = d.paidAmount || 0;
      const remainingAmount =
        d.remainingAmount !== undefined
          ? d.remainingAmount
          : Math.max(0, d.amount - paidAmount);
      const computedStatus = this.calculateStatus({ ...d, remainingAmount, paidAmount }, todayStr);

      return {
        ...d,
        paidAmount,
        remainingAmount,
        status: d.status === 'CANCELLED' || d.status === 'ARCHIVED' ? d.status : computedStatus,
      };
    });
  }

  /**
   * Get Debt Dashboard Summary Metrics with user filtering
   */
  public static getSummary(currentUser?: User): DebtSummary {
    const debts = this.getAllDebts(currentUser);

    const summary: DebtSummary = {
      weDemand: {
        totalOutstanding: 0,
        dueTodayCount: 0,
        dueTodayAmount: 0,
        overdueCount: 0,
        overdueAmount: 0,
        paidCount: 0,
        paidAmount: 0,
        totalCount: 0,
      },
      theyDemand: {
        totalOutstanding: 0,
        dueTodayCount: 0,
        dueTodayAmount: 0,
        overdueCount: 0,
        overdueAmount: 0,
        paidCount: 0,
        paidAmount: 0,
        totalCount: 0,
      },
    };

    debts.forEach(d => {
      const target = d.type === 'WE_DEMAND' ? summary.weDemand : summary.theyDemand;
      target.totalCount += 1;

      const remaining =
        d.remainingAmount !== undefined ? d.remainingAmount : d.status === 'PAID' ? 0 : d.amount;
      const paid =
        d.paidAmount !== undefined ? d.paidAmount : d.status === 'PAID' ? d.amount : 0;

      if (d.status === 'PAID') {
        target.paidCount += 1;
        target.paidAmount += d.amount;
      } else if (d.status !== 'CANCELLED' && d.status !== 'ARCHIVED') {
        target.totalOutstanding += remaining;
        target.paidAmount += paid;

        if (d.status === 'DUE_TODAY') {
          target.dueTodayCount += 1;
          target.dueTodayAmount += remaining;
        } else if (d.status === 'OVERDUE') {
          target.overdueCount += 1;
          target.overdueAmount += remaining;
        }
      }
    });

    return summary;
  }

  /**
   * Create a new independent debt record
   */
  public static createDebt(
    input: {
      id?: string;
      type: DebtType;
      debtorName: string;
      productDescription?: string;
      amount: number;
      paidAmount?: number;
      payments?: DebtPayment[];
      dueDate?: string;
      contact?: string;
      notes?: string;
      shopId?: string;
    },
    user: User
  ): DebtRecord {
    const id = input.id?.trim() || `debt-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const totalAmt = Math.max(0, Number(input.amount) || 0);
    const paidAmt = Math.min(totalAmt, Math.max(0, Number(input.paidAmount) || 0));
    const remainingAmt = Math.max(0, Number((totalAmt - paidAmt).toFixed(2)));

    const initialStatus = this.calculateStatus({
      id,
      type: input.type,
      debtorName: input.debtorName.trim(),
      amount: totalAmt,
      paidAmount: paidAmt,
      remainingAmount: remainingAmt,
      dueDate: input.dueDate,
      status: remainingAmt <= 0 && totalAmt > 0 ? 'PAID' : 'PENDING',
      createdByUserId: user.id,
      createdByName: user.name,
      createdAt: now,
      updatedAt: now,
    });

    const record: DebtRecord = {
      id,
      type: input.type,
      debtorName: input.debtorName.trim(),
      productDescription: (input.productDescription || '').trim(),
      amount: totalAmt,
      paidAmount: paidAmt,
      remainingAmount: remainingAmt,
      payments: input.payments || [],
      dueDate: input.dueDate || undefined,
      contact: (input.contact || '').trim() || undefined,
      notes: (input.notes || '').trim() || undefined,
      status: initialStatus,
      ...(remainingAmt <= 0 && totalAmt > 0
        ? {
            paidAt: this.getTodayStr(),
            paidByUserId: user.id,
            paidByName: user.name,
          }
        : {}),
      createdByUserId: user.id,
      createdByName: user.name,
      shopId: input.shopId || undefined,
      createdAt: now,
      updatedAt: now,
    };

    db.addDebt(record);

    db.enqueueSync({
      id: generateUUID(),
      operation: 'CREATE_DEBT',
      entityType: 'DEBT',
      entityId: record.id,
      payload: record,
      status: 'PENDING',
      createdAt: now,
    });

    return record;
  }

  /**
   * Synchronize a Purchase Order's credit state with Debt Management ("Wanatudai" / THEY_DEMAND).
   * - Creates or updates the linked THEY_DEMAND debt when purchase is UNPAID or PARTIAL.
   * - Marks the linked debt PAID when purchase is switched to PAID or returned down to 0 balance.
   */
  public static syncPurchaseDebt(
    purchase: Purchase,
    user: User,
    options?: {
      dueDate?: string;
      initialPaidAmount?: number;
    }
  ): DebtRecord | undefined {
    const existing = this.findPurchaseLinkedDebt(purchase.id);
    const totalAmt = Math.max(0, Number(purchase.totalAmount) || 0);
    const isCredit = purchase.paymentStatus === 'UNPAID' || purchase.paymentStatus === 'PARTIAL';
    const itemsSummary = (purchase.items || [])
      .slice(0, 3)
      .map(i => `${i.quantity}x ${i.productName}`)
      .join(', ');
    const extraCount = (purchase.items || []).length > 3 ? ` +${purchase.items.length - 3} more` : '';
    const productDescription = purchase.purchaseNumber
      ? `${purchase.purchaseNumber}${itemsSummary ? ` · ${itemsSummary}${extraCount}` : ''}`
      : itemsSummary || 'Credit Purchase';
    const now = new Date().toISOString();

    if (!isCredit) {
      // Purchase is PAID — if there was a linked debt, settle it cleanly
      if (existing && existing.status !== 'PAID') {
        const patch: Partial<DebtRecord> = {
          debtorName: purchase.supplierName,
          contact: purchase.supplierPhone || existing.contact,
          productDescription,
          amount: totalAmt,
          paidAmount: totalAmt,
          remainingAmount: 0,
          status: 'PAID',
          paidAt: this.getTodayStr(),
          paidByUserId: user.id,
          paidByName: user.name,
          updatedAt: now,
        };
        db.updateDebt(existing.id, patch);
        db.enqueueSync({
          id: generateUUID(),
          operation: 'UPDATE_DEBT',
          entityType: 'DEBT',
          entityId: existing.id,
          payload: { ...existing, ...patch },
          status: 'PENDING',
          createdAt: now,
        });
      }
      return undefined;
    }

    if (totalAmt <= 0) {
      if (existing) {
        const patch: Partial<DebtRecord> = {
          amount: 0,
          paidAmount: 0,
          remainingAmount: 0,
          status: 'PAID',
          updatedAt: now,
        };
        db.updateDebt(existing.id, patch);
        db.enqueueSync({
          id: generateUUID(),
          operation: 'UPDATE_DEBT',
          entityType: 'DEBT',
          entityId: existing.id,
          payload: { ...existing, ...patch },
          status: 'PENDING',
          createdAt: now,
        });
      }
      return undefined;
    }

    if (existing) {
      const currentPaid = Math.min(totalAmt, Math.max(0, existing.paidAmount || 0));
      const newRemaining = Math.max(0, Number((totalAmt - currentPaid).toFixed(2)));
      const nextDueDate =
        options?.dueDate !== undefined ? options.dueDate.trim() || undefined : existing.dueDate;
      const computedStatus = this.calculateStatus({
        ...existing,
        amount: totalAmt,
        paidAmount: currentPaid,
        remainingAmount: newRemaining,
        dueDate: nextDueDate,
        status: newRemaining <= 0 ? 'PAID' : 'PENDING',
      });

      const patch: Partial<DebtRecord> = {
        shopId: purchase.shopId || existing.shopId,
        debtorName: purchase.supplierName,
        contact: purchase.supplierPhone || existing.contact,
        productDescription,
        amount: totalAmt,
        paidAmount: currentPaid,
        remainingAmount: newRemaining,
        dueDate: nextDueDate,
        notes: purchase.notes?.trim() || existing.notes,
        status: computedStatus,
        ...(newRemaining <= 0
          ? {
              paidAt: existing.paidAt || this.getTodayStr(),
              paidByUserId: existing.paidByUserId || user.id,
              paidByName: existing.paidByName || user.name,
            }
          : {}),
        updatedAt: now,
      };

      db.updateDebt(existing.id, patch);
      const updated: DebtRecord = { ...existing, ...patch };
      db.enqueueSync({
        id: generateUUID(),
        operation: 'UPDATE_DEBT',
        entityType: 'DEBT',
        entityId: existing.id,
        payload: updated,
        status: 'PENDING',
        createdAt: now,
      });

      // If return/edit reduced total down to paidAmount, also mark purchase PAID
      if (newRemaining <= 0 && purchase.paymentStatus !== 'PAID') {
        const purchases = db.getPurchases();
        const pIdx = purchases.findIndex(p => p.id === purchase.id);
        if (pIdx !== -1) {
          const settledPurchase: Purchase = {
            ...purchases[pIdx],
            paymentStatus: 'PAID',
            updatedAt: now,
          };
          purchases[pIdx] = settledPurchase;
          db.savePurchases(purchases);
          db.enqueueSync({
            id: generateUUID(),
            operation: 'UPDATE_PURCHASE',
            entityType: 'PURCHASE',
            entityId: purchase.id,
            payload: settledPurchase,
            status: 'PENDING',
            createdAt: now,
          });
        }
      }

      return updated;
    }

    // Create a fresh linked THEY_DEMAND debt
    const rawInitialPaid =
      purchase.paymentStatus === 'PARTIAL' ? Number(options?.initialPaidAmount) || 0 : 0;
    const clampedInitialPaid = Math.min(totalAmt, Math.max(0, Number(rawInitialPaid.toFixed(2))));
    const remainingAfterInitial = Math.max(0, Number((totalAmt - clampedInitialPaid).toFixed(2)));
    const debtId = this.getPurchaseLinkedDebtId(purchase.id);
    const paymentDate = purchase.date || this.getTodayStr();

    const initialPayments: DebtPayment[] =
      clampedInitialPaid > 0
        ? [
            {
              id: `pay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              debtId,
              amount: clampedInitialPaid,
              paymentDate,
              paymentMethod: 'CASH',
              paidByUserId: user.id,
              paidByName: user.name,
              notes: `Initial upfront payment on ${purchase.purchaseNumber}`,
              remainingAfter: remainingAfterInitial,
              createdAt: now,
            },
          ]
        : [];

    const created = this.createDebt(
      {
        id: debtId,
        type: 'THEY_DEMAND',
        shopId: purchase.shopId,
        debtorName: purchase.supplierName,
        contact: purchase.supplierPhone,
        productDescription,
        amount: totalAmt,
        paidAmount: clampedInitialPaid,
        payments: initialPayments,
        dueDate: options?.dueDate?.trim() || undefined,
        notes: purchase.notes?.trim() || `Purchase ${purchase.purchaseNumber}`,
      },
      user
    );

    return created;
  }

  /**
   * Delete any linked debt when a credit purchase is voided/deleted
   */
  public static removePurchaseLinkedDebt(purchaseId: string, user?: User): boolean {
    const existing = this.findPurchaseLinkedDebt(purchaseId);
    if (!existing) return false;
    return this.deleteDebt(existing.id, user);
  }

  /**
   * Record a partial or full payment on a debt with ownership check.
   * Automatically syncs linked Purchase Order status (PARTIAL / PAID) when a THEY_DEMAND debt is paid.
   */
  public static recordPayment(
    debtId: string,
    paymentAmount: number,
    user: User,
    options?: {
      paymentDate?: string;
      paymentMethod?: string;
      notes?: string;
    }
  ): { success: boolean; debt?: DebtRecord; settledPurchase?: Purchase; error?: string } {
    const rawDebts = db.getDebts();
    const existing = rawDebts.find(d => d.id === debtId);
    if (!existing) {
      return { success: false, error: 'Rekodi ya deni haijapatikana / Debt not found' };
    }

    // Ownership / Shop Admin scope check
    if (!this.canUserAccessDebt(existing, user)) {
      return {
        success: false,
        error: isShopAdmin(user)
          ? 'Unaweza kusimamia madeni ya duka unalosimamia tu / You can only manage debts for your shop.'
          : 'Unaweza kusimamia madeni yako tu / You can only manage your own debts.',
      };
    }

    if (paymentAmount <= 0) {
      return {
        success: false,
        error: 'Kiasi cha malipo kinapaswa kuwa zaidi ya 0 / Payment amount must be > 0',
      };
    }

    const currentPaid = existing.paidAmount || (existing.status === 'PAID' ? existing.amount : 0);
    const currentRemaining =
      existing.remainingAmount !== undefined
        ? existing.remainingAmount
        : Math.max(0, existing.amount - currentPaid);

    if (paymentAmount > currentRemaining + 0.01 && currentRemaining > 0) {
      return {
        success: false,
        error: `Kiasi kinacholipwa (TSh ${paymentAmount.toLocaleString()}) kinazidi salio lililobaki (TSh ${currentRemaining.toLocaleString()})`,
      };
    }

    const appliedAmt =
      currentRemaining > 0 ? Math.min(paymentAmount, currentRemaining) : paymentAmount;
    const newPaidAmount = Number((currentPaid + appliedAmt).toFixed(2));
    const newRemaining = Math.max(0, Number((existing.amount - newPaidAmount).toFixed(2)));
    const isFullyPaid = newRemaining <= 0.005;
    const finalRemaining = isFullyPaid ? 0 : newRemaining;
    const finalPaid = isFullyPaid ? existing.amount : newPaidAmount;
    const paymentDate = options?.paymentDate || this.getTodayStr();
    const now = new Date().toISOString();

    const paymentEntry: DebtPayment = {
      id: `pay-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      debtId: existing.id,
      amount: Number(appliedAmt.toFixed(2)),
      paymentDate,
      paymentMethod: options?.paymentMethod || 'CASH',
      paidByUserId: user.id,
      paidByName: user.name,
      notes: options?.notes?.trim() || undefined,
      remainingAfter: finalRemaining,
      createdAt: now,
    };

    const existingPayments = existing.payments || [];
    const updatedPayments = [...existingPayments, paymentEntry];

    const newStatus: DebtStatus = isFullyPaid ? 'PAID' : 'PARTIALLY_PAID';

    const patch: Partial<DebtRecord> = {
      paidAmount: finalPaid,
      remainingAmount: finalRemaining,
      payments: updatedPayments,
      status: newStatus,
      updatedAt: now,
      ...(isFullyPaid
        ? {
            paidAt: paymentDate,
            paidByUserId: user.id,
            paidByName: user.name,
            paymentNotes: options?.notes?.trim() || undefined,
          }
        : {}),
    };

    db.updateDebt(debtId, patch);

    const updated: DebtRecord = { ...existing, ...patch };

    db.enqueueSync({
      id: generateUUID(),
      operation: 'UPDATE_DEBT',
      entityType: 'DEBT',
      entityId: debtId,
      payload: updated,
      status: 'PENDING',
      createdAt: now,
    });

    // Bidirectional Purchase Order Sync for THEY_DEMAND debts
    let settledPurchase: Purchase | undefined;
    if (updated.type === 'THEY_DEMAND') {
      const linkedPurchaseId = this.extractPurchaseIdFromDebt(updated);
      if (linkedPurchaseId) {
        const purchases = db.getPurchases();
        const pIdx = purchases.findIndex(p => p.id === linkedPurchaseId);
        if (pIdx !== -1) {
          const linkedPurchase = purchases[pIdx];
          if (isFullyPaid && linkedPurchase.paymentStatus !== 'PAID') {
            const nextPurchase: Purchase = {
              ...linkedPurchase,
              paymentStatus: 'PAID',
              updatedAt: now,
            };
            purchases[pIdx] = nextPurchase;
            db.savePurchases(purchases);
            db.enqueueSync({
              id: generateUUID(),
              operation: 'UPDATE_PURCHASE',
              entityType: 'PURCHASE',
              entityId: linkedPurchase.id,
              payload: nextPurchase,
              status: 'PENDING',
              createdAt: now,
            });
            settledPurchase = nextPurchase;
          } else if (
            !isFullyPaid &&
            finalPaid > 0 &&
            linkedPurchase.paymentStatus === 'UNPAID'
          ) {
            const nextPurchase: Purchase = {
              ...linkedPurchase,
              paymentStatus: 'PARTIAL',
              updatedAt: now,
            };
            purchases[pIdx] = nextPurchase;
            db.savePurchases(purchases);
            db.enqueueSync({
              id: generateUUID(),
              operation: 'UPDATE_PURCHASE',
              entityType: 'PURCHASE',
              entityId: linkedPurchase.id,
              payload: nextPurchase,
              status: 'PENDING',
              createdAt: now,
            });
          }
        }
      }
    }

    return { success: true, debt: updated, settledPurchase };
  }

  /**
   * Aggregate all THEY_DEMAND debts & legacy credit purchases for a given supplier + shop.
   * Returned oldest-first for FIFO auto-distribution.
   */
  public static getSupplierPayables(
    params: {
      shopId?: string;
      supplierName: string;
      sourceKeys?: string[];
    },
    currentUser?: User
  ): SupplierPayableItem[] {
    const nameKeys = new Set<string>(
      [params.supplierName, ...(params.sourceKeys || [])]
        .map(k => (k || '').trim().toLowerCase())
        .filter(Boolean)
    );
    if (nameKeys.size === 0) return [];

    const matchesSupplier = (name?: string) => nameKeys.has((name || '').trim().toLowerCase());
    const matchesShop = (recordShopId?: string) =>
      !params.shopId || !recordShopId || recordShopId === params.shopId;

    const allDebts = this.getAllDebts(currentUser);
    const allPurchases = db.getPurchases();
    const purchaseById = new Map<string, Purchase>();
    for (const p of allPurchases) {
      purchaseById.set(p.id, p);
    }

    const items: SupplierPayableItem[] = [];
    const coveredPurchaseIds = new Set<string>();

    for (const debt of allDebts) {
      if (debt.type !== 'THEY_DEMAND') continue;
      if (debt.status === 'CANCELLED' || debt.status === 'ARCHIVED') continue;
      if (!matchesShop(debt.shopId)) continue;

      const linkedPurchaseId = this.extractPurchaseIdFromDebt(debt);
      const linkedPurchase = linkedPurchaseId ? purchaseById.get(linkedPurchaseId) : undefined;

      const isMatch =
        matchesSupplier(debt.debtorName) ||
        (linkedPurchase && matchesSupplier(linkedPurchase.supplierName));
      if (!isMatch) continue;

      if (linkedPurchaseId) {
        coveredPurchaseIds.add(linkedPurchaseId);
      }

      const totalAmount = Math.max(0, Number(debt.amount) || 0);
      const paidAmount = Math.max(
        0,
        debt.paidAmount !== undefined
          ? Number(debt.paidAmount)
          : debt.status === 'PAID'
            ? totalAmount
            : 0
      );
      const remainingAmount =
        debt.status === 'PAID'
          ? 0
          : Math.max(
              0,
              debt.remainingAmount !== undefined
                ? Number(debt.remainingAmount)
                : Number((totalAmount - paidAmount).toFixed(2))
            );

      items.push({
        id: debt.id,
        debtId: debt.id,
        purchaseId: linkedPurchase?.id || linkedPurchaseId || undefined,
        purchaseNumber: linkedPurchase?.purchaseNumber,
        description:
          debt.productDescription ||
          linkedPurchase?.purchaseNumber ||
          `Supplier Debt (${debt.debtorName})`,
        date: linkedPurchase?.date || (debt.createdAt || '').slice(0, 10) || this.getTodayStr(),
        dueDate: debt.dueDate,
        totalAmount,
        paidAmount,
        remainingAmount,
        status: debt.status,
        debt,
      });
    }

    // Include any legacy UNPAID / PARTIAL purchases for this supplier that don't have a linked debt yet
    for (const p of allPurchases) {
      if (p.paymentStatus === 'PAID') continue;
      if (coveredPurchaseIds.has(p.id)) continue;
      if (!matchesShop(p.shopId)) continue;
      if (!matchesSupplier(p.supplierName)) continue;

      const totalAmount = Math.max(0, Number(p.totalAmount) || 0);
      if (totalAmount <= 0) continue;

      const itemsSummary = (p.items || [])
        .slice(0, 2)
        .map(i => `${i.quantity}x ${i.productName}`)
        .join(', ');

      items.push({
        id: p.id,
        purchaseId: p.id,
        purchaseNumber: p.purchaseNumber,
        description: p.purchaseNumber
          ? `${p.purchaseNumber}${itemsSummary ? ` · ${itemsSummary}` : ''}`
          : itemsSummary || 'Credit Purchase',
        date: p.date || (p.createdAt || '').slice(0, 10) || this.getTodayStr(),
        totalAmount,
        paidAmount: 0,
        remainingAmount: totalAmount,
        status: p.paymentStatus === 'PARTIAL' ? 'PARTIALLY_PAID' : 'PENDING',
      });
    }

    // Oldest first so FIFO auto-distribution settles oldest credit orders first
    return items.sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        (a.debt?.createdAt || '').localeCompare(b.debt?.createdAt || '')
    );
  }

  /**
   * Pay a supplier either toward a specific PO/debt (`targetItemId`) or auto-distributed oldest-first.
   * Automatically settles linked Purchase Orders to Paid in Full when balance reaches 0.
   */
  public static paySupplierDebts(
    params: {
      shopId?: string;
      supplierName: string;
      supplierPhone?: string;
      sourceKeys?: string[];
      amount: number;
      paymentDate?: string;
      paymentMethod?: string;
      notes?: string;
      targetItemId?: string;
    },
    user: User
  ): {
    success: boolean;
    appliedAmount?: number;
    settledPurchaseCount?: number;
    error?: string;
  } {
    const amount = Number(params.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Enter a valid payment amount greater than 0.' };
    }

    const payables = this.getSupplierPayables(
      {
        shopId: params.shopId,
        supplierName: params.supplierName,
        sourceKeys: params.sourceKeys,
      },
      user
    );
    const openPayables = payables.filter(p => p.remainingAmount > 0);
    if (openPayables.length === 0) {
      return { success: false, error: 'This supplier has no open credit balance.' };
    }

    let targets: SupplierPayableItem[];
    if (params.targetItemId && params.targetItemId !== 'AUTO') {
      const target = openPayables.find(
        p =>
          p.id === params.targetItemId ||
          p.debtId === params.targetItemId ||
          p.purchaseId === params.targetItemId
      );
      if (!target) {
        return { success: false, error: 'Selected credit purchase or debt was not found.' };
      }
      if (amount > target.remainingAmount + 0.01) {
        return {
          success: false,
          error: `Amount exceeds remaining balance (${target.remainingAmount.toLocaleString()}) for ${
            target.purchaseNumber || target.description
          }.`,
        };
      }
      targets = [target];
    } else {
      const totalOpen = openPayables.reduce((sum, p) => sum + p.remainingAmount, 0);
      if (amount > totalOpen + 0.01) {
        return {
          success: false,
          error: `Amount exceeds supplier total balance owed (${totalOpen.toLocaleString()}).`,
        };
      }
      targets = openPayables;
    }

    let pool = amount;
    let appliedAmount = 0;
    let settledPurchaseCount = 0;

    for (const item of targets) {
      if (pool <= 0.005) break;

      let debtId = item.debtId;
      if (!debtId && item.purchaseId) {
        const purchase = db.getPurchases().find(p => p.id === item.purchaseId);
        if (purchase) {
          const synced = this.syncPurchaseDebt(purchase, user);
          debtId = synced?.id;
        }
      }
      if (!debtId) continue;

      const payChunk = Number(Math.min(pool, item.remainingAmount).toFixed(2));
      if (payChunk <= 0) continue;

      const res = this.recordPayment(debtId, payChunk, user, {
        paymentDate: params.paymentDate || this.getTodayStr(),
        paymentMethod: params.paymentMethod || 'CASH',
        notes: params.notes,
      });

      if (!res.success) {
        if (appliedAmount > 0) break;
        return { success: false, error: res.error || 'Could not record payment.' };
      }

      appliedAmount = Number((appliedAmount + payChunk).toFixed(2));
      pool = Math.max(0, Number((pool - payChunk).toFixed(2)));
      if (res.settledPurchase) {
        settledPurchaseCount += 1;
      }
    }

    if (appliedAmount <= 0) {
      return { success: false, error: 'No payment could be applied to open credit records.' };
    }

    return {
      success: true,
      appliedAmount,
      settledPurchaseCount,
    };
  }

  /**
   * Mark a debt as fully Paid with ownership check
   */
  public static markAsPaid(
    debtId: string,
    user: User,
    paymentNotes?: string,
    paymentDate: string = new Date().toISOString()
  ): boolean {
    const rawDebts = db.getDebts();
    const existing = rawDebts.find(d => d.id === debtId);
    if (!existing) return false;

    if (!this.canUserAccessDebt(existing, user)) {
      return false;
    }

    const currentPaid = existing.paidAmount || 0;
    const currentRemaining =
      existing.remainingAmount !== undefined
        ? existing.remainingAmount
        : Math.max(0, existing.amount - currentPaid);

    const res = this.recordPayment(
      debtId,
      currentRemaining > 0 ? currentRemaining : existing.amount,
      user,
      {
        paymentDate: paymentDate.slice(0, 10),
        notes: paymentNotes,
        paymentMethod: 'CASH',
      }
    );

    return res.success;
  }

  /**
   * Update an existing debt record with ownership check
   */
  public static updateDebt(debtId: string, patch: Partial<DebtRecord>, currentUser?: User): boolean {
    const rawDebts = db.getDebts();
    const existing = rawDebts.find(d => d.id === debtId);
    if (!existing) return false;

    if (currentUser && !this.canUserAccessDebt(existing, currentUser)) {
      return false;
    }

    if (patch.amount !== undefined) {
      const paid = patch.paidAmount !== undefined ? patch.paidAmount : existing.paidAmount || 0;
      patch.remainingAmount = Math.max(0, patch.amount - paid);
      if (patch.remainingAmount <= 0) {
        patch.status = 'PAID';
      }
    }

    const now = new Date().toISOString();
    patch.updatedAt = now;
    db.updateDebt(debtId, patch);

    const updated = { ...existing, ...patch };
    db.enqueueSync({
      id: generateUUID(),
      operation: 'UPDATE_DEBT',
      entityType: 'DEBT',
      entityId: debtId,
      payload: updated,
      status: 'PENDING',
      createdAt: now,
    });

    // If a purchase-linked THEY_DEMAND debt was edited to PAID, settle the linked purchase too
    if (updated.type === 'THEY_DEMAND' && updated.status === 'PAID') {
      const linkedPurchaseId = this.extractPurchaseIdFromDebt(updated);
      if (linkedPurchaseId) {
        const purchases = db.getPurchases();
        const pIdx = purchases.findIndex(p => p.id === linkedPurchaseId);
        if (pIdx !== -1 && purchases[pIdx].paymentStatus !== 'PAID') {
          const settledPurchase: Purchase = {
            ...purchases[pIdx],
            paymentStatus: 'PAID',
            updatedAt: now,
          };
          purchases[pIdx] = settledPurchase;
          db.savePurchases(purchases);
          db.enqueueSync({
            id: generateUUID(),
            operation: 'UPDATE_PURCHASE',
            entityType: 'PURCHASE',
            entityId: linkedPurchaseId,
            payload: settledPurchase,
            status: 'PENDING',
            createdAt: now,
          });
        }
      }
    }

    return true;
  }

  /**
   * Delete a debt record with ownership check
   */
  public static deleteDebt(debtId: string, currentUser?: User): boolean {
    const rawDebts = db.getDebts();
    const existing = rawDebts.find(d => d.id === debtId);
    if (!existing) return false;

    if (currentUser && !this.canUserAccessDebt(existing, currentUser)) {
      return false;
    }

    db.deleteDebt(debtId);

    db.enqueueSync({
      id: generateUUID(),
      operation: 'DELETE_DEBT',
      entityType: 'DEBT',
      entityId: debtId,
      payload: { id: debtId },
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });

    return true;
  }
}
