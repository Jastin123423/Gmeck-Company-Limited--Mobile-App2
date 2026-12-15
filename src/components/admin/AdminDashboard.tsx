import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  DollarSign,
  TrendingDown,
  ShoppingCart,
  AlertTriangle,
  Users,
  Package,
  Calendar,
  Layers,
  ArrowRight,
  Shield,
  CreditCard,
  Wallet,
  EyeOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ReportService } from '../../services/reportService';
import { DebtService } from '../../services/debtService';
import { formatCurrency } from '../../utils/formatters';
import { getShopAdminShopIds, hasAdminAccess, isPlatformAdmin, isShopAdmin } from '../../utils/permissions';
import { formatSaleDisplayDateTime, getLocalYMD } from '../../utils/saleDate';
import { useBrowserHideDashboard } from '../../utils/dashboardVisibility';

export const AdminDashboard: React.FC = () => {
  const { currentUser, dbState, setActiveTab, showReceipt, selectedShopId, currentShop } = useApp();
  const [timeFilter, setTimeFilter] = useState<'today' | 'week' | 'month' | 'all'>('today');
  const [isDashboardHidden] = useBrowserHideDashboard();

  if (!currentUser || !hasAdminAccess(currentUser)) return null;

  const platformAdmin = isPlatformAdmin(currentUser);
  const shopAdm = isShopAdmin(currentUser);
  const managedShopIds = getShopAdminShopIds(currentUser);
  const managedShops = (dbState.shops || []).filter(s => managedShopIds.includes(s.id));

  const effectiveShopId = platformAdmin
    ? selectedShopId
    : shopAdm
      ? managedShops.length > 1 && selectedShopId === 'ALL'
        ? 'ALL'
        : managedShopIds.includes(selectedShopId)
          ? selectedShopId
          : managedShops[0]?.id || ''
      : selectedShopId;

  const effectiveShop =
    effectiveShopId === 'ALL'
      ? null
      : (dbState.shops || []).find(s => s.id === effectiveShopId) || currentShop;

  const settings = dbState.settings;

  // Compute date range based on filter (strict local calendar days)
  const dateRange = useMemo(() => {
    const now = new Date();
    const todayStr = getLocalYMD(now);
    if (timeFilter === 'today') {
      return { from: todayStr, to: todayStr };
    }
    if (timeFilter === 'week') {
      const past = new Date(now);
      past.setDate(past.getDate() - 6);
      return { from: getLocalYMD(past), to: todayStr };
    }
    if (timeFilter === 'month') {
      const past = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: getLocalYMD(past), to: todayStr };
    }
    return {};
  }, [timeFilter]);

  const summary = useMemo(() => {
    return ReportService.getFinancialSummary(
      dateRange,
      { shopId: effectiveShopId },
      currentUser
    );
  }, [dateRange, effectiveShopId, currentUser, dbState]);

  // Supplier Balance Owed (Wanatudai) matching Supplier List & Debt Management
  const supplierDebtSummary = useMemo(() => {
    const matchesScope = (shopId?: string) => {
      if (!platformAdmin && shopId && !managedShopIds.includes(shopId)) return false;
      if (effectiveShopId && effectiveShopId !== 'ALL') {
        return shopId === effectiveShopId;
      }
      return true;
    };

    const allDebts = DebtService.getAllDebts(currentUser);
    const coveredPurchaseIds = new Set<string>();
    const suppliersWithDebt = new Set<string>();
    let totalOwed = 0;

    for (const d of allDebts) {
      if (d.type !== 'THEY_DEMAND') continue;
      if (!matchesScope(d.shopId)) continue;

      const linkedPid = DebtService.extractPurchaseIdFromDebt(d);
      if (linkedPid) coveredPurchaseIds.add(linkedPid);

      if (d.status === 'PAID' || d.status === 'CANCELLED' || d.status === 'ARCHIVED') continue;

      const remaining = Math.max(
        0,
        d.remainingAmount !== undefined
          ? Number(d.remainingAmount)
          : Number(d.amount || 0) - Number(d.paidAmount || 0)
      );

      if (remaining > 0) {
        totalOwed += remaining;
        const supName = (d.debtorName || '').trim().toLowerCase();
        if (supName) {
          suppliersWithDebt.add(`${d.shopId || ''}::${supName}`);
        }
      }
    }

    for (const p of dbState.purchases || []) {
      if (p.paymentStatus === 'PAID') continue;
      if (coveredPurchaseIds.has(p.id)) continue;
      if (!matchesScope(p.shopId)) continue;

      const amt = Math.max(0, Number(p.totalAmount) || 0);
      if (amt > 0) {
        totalOwed += amt;
        const supName = (p.supplierName || '').trim().toLowerCase();
        if (supName && supName !== 'walk-in supplier') {
          suppliersWithDebt.add(`${p.shopId || ''}::${supName}`);
        }
      }
    }

    return {
      totalOwed: Number(totalOwed.toFixed(2)),
      suppliersWithDebtCount: suppliersWithDebt.size,
    };
  }, [currentUser, dbState.debts, dbState.purchases, effectiveShopId, platformAdmin, managedShopIds]);

  // Inventory stats filtered by managed shops and selected shop
  const lowStockProducts = (dbState.products || []).filter(
    p =>
      p.status === 'ACTIVE' &&
      p.currentStock <= p.minStock &&
      (platformAdmin || managedShopIds.includes(p.shopId)) &&
      (!effectiveShopId || effectiveShopId === 'ALL' || p.shopId === effectiveShopId)
  );

  const shopScopeLabel = effectiveShopId === 'ALL'
    ? (platformAdmin ? 'Company Overview (All Shops)' : 'All Managed Shops')
    : effectiveShop?.name || 'Selected Shop';

  return (
    <div id="admin-dashboard-view" className="flex-1 p-3.5 sm:p-6 bg-slate-950 text-slate-100 overflow-y-auto">
      {/* Top Header & Range Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {platformAdmin ? 'Executive Business Overview' : 'Shop Business Overview'}
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px] font-bold border border-blue-500/30">
              {shopScopeLabel}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {effectiveShopId === 'ALL'
              ? (platformAdmin
                  ? 'Consolidated company-wide financial performance across all business units'
                  : 'Consolidated financial performance across your managed shops')
              : `Real-time analytics and financial metrics for ${effectiveShop?.name || 'selected shop'}`}
          </p>
        </div>

        {/* Date Filters */}
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs font-semibold overflow-x-auto max-w-full">
          {[
            { id: 'today', label: 'Today' },
            { id: 'week', label: 'Last 7 Days' },
            { id: 'month', label: 'This Month' },
            { id: 'all', label: 'All Time' },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setTimeFilter(f.id as any)}
              className={`px-3 py-1.5 rounded-lg transition whitespace-nowrap ${
                timeFilter === f.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-6">
        {/* Gross Sales */}
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Gross Sales</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {isDashboardHidden ? (
              <span className="inline-flex items-center py-0.5 text-slate-400" aria-label="Gross Sales hidden">
                <EyeOff className="w-6 h-6" />
              </span>
            ) : (
              formatCurrency(summary.totalGrossSales, settings.currencySymbol)
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1">
            {isDashboardHidden ? (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <EyeOff className="w-3 h-3" />
                <span>completed orders</span>
              </span>
            ) : (
              <span>{summary.transactionCount} completed orders</span>
            )}
          </div>
        </div>

        {/* Gross Profit */}
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Gross Profit</span>
            <TrendingUp className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-blue-300 font-mono">
            {isDashboardHidden ? (
              <span className="inline-flex items-center py-0.5 text-slate-400" aria-label="Gross Profit hidden">
                <EyeOff className="w-6 h-6" />
              </span>
            ) : (
              formatCurrency(summary.totalGrossProfit, settings.currencySymbol)
            )}
          </div>
          <div className="text-[11px] text-blue-400/80 mt-1 font-medium">
            {isDashboardHidden ? (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <span>Margin:</span>
                <EyeOff className="w-3 h-3" />
              </span>
            ) : (
              <>Margin: {summary.profitMarginPercent}% of sales</>
            )}
          </div>
        </div>

        {/* Operating Expenses */}
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Expenses</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-300 font-mono">
            {formatCurrency(summary.totalExpenses, settings.currencySymbol)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            COGS: {formatCurrency(summary.totalCostOfGoods, settings.currencySymbol)}
          </div>
        </div>

        {/* Net Result */}
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Net Bottom Line</span>
            <Shield className="w-4 h-4 text-amber-400" />
          </div>
          <div
            className={`text-2xl font-bold font-mono ${
              summary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(summary.netProfit, settings.currencySymbol)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Net Margin: {summary.netMarginPercent}%
          </div>
        </div>

        {/* Balance Owed (Wanatudai) */}
        <button
          type="button"
          id="dashboard-balance-owed-card"
          onClick={() => setActiveTab('debts')}
          className="p-4 bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-xl text-left transition"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2 gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Balance Owed (Wanatudai)</span>
            <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <div
            className={`text-2xl font-bold font-mono ${
              supplierDebtSummary.totalOwed > 0 ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {formatCurrency(supplierDebtSummary.totalOwed, settings.currencySymbol)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {supplierDebtSummary.suppliersWithDebtCount > 0
              ? `${supplierDebtSummary.suppliersWithDebtCount} supplier(s) on credit`
              : 'All suppliers settled'}
          </div>
        </button>
      </div>

      {/* Low Stock Warning Box */}
      {lowStockProducts.length > 0 && (
        <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h4 className="text-xs font-bold text-amber-300">
                Action Required: {lowStockProducts.length} Product(s) Below Minimum Stock
              </h4>
              <p className="text-xs text-amber-200/80 mt-0.5">
                Restock through the Purchases or Inventory adjustment module to prevent checkout shortages.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('inventory')}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shrink-0"
          >
            Manage Inventory
          </button>
        </div>
      )}

      {/* 2-Column Section: Top Products & Sales by Seller */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Top Products */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-400" />
              <h3 className="text-sm font-bold text-white">Top Selling Products</h3>
            </div>
            <span className="text-xs text-slate-400">By Revenue</span>
          </div>

          {(summary.topProducts || []).length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">No product sales in this period.</div>
          ) : (
            <div className="space-y-3">
              {(summary.topProducts || []).map((p, idx) => (
                <div
                  key={p.sku}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800/80 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-300 font-bold flex items-center justify-center text-[10px]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{p.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {p.unitsSold} units sold • SKU: {p.sku}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-emerald-400">
                      {formatCurrency(p.revenue, settings.currencySymbol)}
                    </div>
                    <div className="text-[10px] text-blue-400 font-mono">
                      +${p.profit.toFixed(2)} profit
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sales by Seller Leaderboard */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-400" />
              <h3 className="text-sm font-bold text-white">Seller Performance Breakdown</h3>
            </div>
            <button
              onClick={() => setActiveTab('sellers')}
              className="text-xs text-blue-400 hover:text-blue-300 font-semibold transition"
            >
              Manage Sellers
            </button>
          </div>

          {(summary.sellerSales || []).length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">No seller records in this period.</div>
          ) : (
            <div className="space-y-3">
              {(summary.sellerSales || []).map(seller => (
                <div
                  key={seller.name}
                  className="p-3 rounded-lg bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-300 border border-blue-500/30 flex items-center justify-center font-bold">
                      {seller.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-semibold text-white">{seller.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {seller.count} transaction(s) completed
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-mono font-bold text-white">
                      {formatCurrency(seller.total, settings.currencySymbol)}
                    </div>
                    <div className="text-[10px] text-emerald-400 font-mono">
                      Gross Profit: {formatCurrency(seller.profit, settings.currencySymbol)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Business Transactions */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-5 shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-white">Recent Transactions</h3>
            <p className="text-xs text-slate-400 mt-0.5">Live store receipts saved to local database</p>
          </div>
          <button
            onClick={() => setActiveTab('sales')}
            className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1 transition"
          >
            <span>View All Sales</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {(summary.filteredSales || []).length === 0 ? (
          <div className="py-8 text-center text-slate-500 text-xs">
            No transactions found for the selected shop/period.
          </div>
        ) : (
          <>
            {/* Mobile View: Cards (< lg) */}
            <div className="lg:hidden divide-y divide-slate-800/80">
              {(summary.filteredSales || []).slice(0, 6).map(sale => (
                <div key={sale.id} className="py-3 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-white">{sale.receiptNumber}</div>
                      <div className="text-[11px] text-slate-400">{formatSaleDisplayDateTime(sale)}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-white">
                        {formatCurrency(sale.total, settings.currencySymbol)}
                      </div>
                      <div className="font-mono text-[10px] text-emerald-400 font-bold">
                        +{formatCurrency(sale.grossProfit, settings.currencySymbol)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {(sale.items || []).map((item, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700/60 text-[10px] text-slate-200"
                      >
                        <span className="font-bold text-blue-400">{item.quantity}x</span>
                        <span className="truncate max-w-[120px]">{item.productName}</span>
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span>{sale.sellerName} • <span className="text-slate-300">{sale.paymentMethod}</span></span>
                    <button
                      onClick={() => showReceipt(sale)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition"
                    >
                      Receipt
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop View: Table (lg+) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2.5 font-semibold">Receipt #</th>
                    <th className="pb-2.5 font-semibold">Date & Time</th>
                    <th className="pb-2.5 font-semibold">Products Sold</th>
                    <th className="pb-2.5 font-semibold">Shop & Cashier</th>
                    <th className="pb-2.5 font-semibold">Payment</th>
                    <th className="pb-2.5 text-right font-semibold">Cost (COGS)</th>
                    <th className="pb-2.5 text-right font-semibold">Total Revenue</th>
                    <th className="pb-2.5 text-right font-semibold">Profit</th>
                    <th className="pb-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(summary.filteredSales || []).slice(0, 6).map(sale => (
                    <tr key={sale.id} className="hover:bg-slate-850/60 transition">
                      <td className="py-3 font-mono font-semibold text-white">
                        <div>{sale.receiptNumber}</div>
                      </td>
                      <td className="py-3 text-slate-400 whitespace-nowrap">
                        {formatSaleDisplayDateTime(sale)}
                      </td>
                      <td className="py-3 max-w-xs">
                        <div className="flex flex-wrap gap-1">
                          {(sale.items || []).map((item, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700/60 text-[11px] text-slate-200"
                              title={`${item.quantity}x ${item.productName} @ ${formatCurrency(item.unitPrice, settings.currencySymbol)}`}
                            >
                              <span className="font-bold text-blue-400">{item.quantity}x</span>
                              <span className="truncate max-w-[120px]">{item.productName}</span>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 text-slate-300">
                        <div className="font-medium text-white">{sale.sellerName}</div>
                        <div className="text-[10px] text-slate-500">{sale.shopName}</div>
                      </td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] uppercase font-medium">
                          {sale.paymentMethod}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono text-slate-400">
                        {formatCurrency(sale.costOfGoods, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-right font-mono font-bold text-white">
                        {formatCurrency(sale.total, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-right font-mono font-bold text-emerald-400">
                        +{formatCurrency(sale.grossProfit, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => showReceipt(sale)}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition"
                        >
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
