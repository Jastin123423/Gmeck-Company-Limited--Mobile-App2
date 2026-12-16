import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Gift,
  Search,
  Target,
  Trophy,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ReportService } from '../../services/reportService';
import { formatCurrency } from '../../utils/formatters';
import { isSaleInDateRange } from '../../utils/saleDate';
import { computeTargetProgress, getAssistantTargets } from '../../utils/assistantChallenge';
import {
  getAdminManagedShops,
  hasAdminAccess,
  isPlatformAdmin,
  isShopAdmin,
} from '../../utils/permissions';

type WinnerPeriod = 'today' | 'week' | 'month' | 'custom';
type WinnerCategoryFilter = 'ALL' | 'FAIDA' | 'UNITS';

function toLocalYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeRange(period: WinnerPeriod, customFrom: string, customTo: string) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  if (period === 'today') {
    const d = toLocalYMD(now);
    return { from: d, to: d };
  }
  if (period === 'week') {
    const past = new Date(now);
    past.setDate(past.getDate() - 6);
    return { from: toLocalYMD(past), to: toLocalYMD(now) };
  }
  if (period === 'month') {
    const past = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toLocalYMD(past), to: toLocalYMD(now) };
  }
  return { from: customFrom || undefined, to: customTo || undefined };
}

export const AdminPrizeWinners: React.FC = () => {
  const { currentUser, dbState, availableShops, currentShop, setActiveTab } = useApp();

  const [period, setPeriod] = useState<WinnerPeriod>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [shopFilter, setShopFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState<WinnerCategoryFilter>('ALL');
  const [search, setSearch] = useState('');

  const platformAdmin = isPlatformAdmin(currentUser);
  const shopAdmin = isShopAdmin(currentUser);
  const isAdminViewer = Boolean(
    currentUser && (hasAdminAccess(currentUser) || currentUser.permissions?.canViewReports)
  );
  const settings = dbState.settings;
  const targets = useMemo(() => getAssistantTargets(settings), [settings]);

  const shops = useMemo(() => {
    const allShops = dbState.shops || [];
    if (!currentUser) return [];
    if (platformAdmin) return allShops;
    if (shopAdmin) return getAdminManagedShops(currentUser, allShops);
    if (availableShops && availableShops.length > 0) return availableShops;
    const assignedIds = currentUser.assignedShopIds || [];
    if (assignedIds.length > 0) {
      return allShops.filter((s: any) => assignedIds.includes(s.id));
    }
    return currentShop ? [currentShop] : [];
  }, [dbState.shops, currentUser, platformAdmin, shopAdmin, availableShops, currentShop]);

  const effectiveShopFilter = useMemo(() => {
    if (platformAdmin) return shopFilter;
    if (shops.length <= 1) return shops[0]?.id || 'ALL';
    if (shopFilter === 'ALL' || shops.some((s: any) => s.id === shopFilter)) {
      return shopFilter;
    }
    return 'ALL';
  }, [platformAdmin, shops, shopFilter]);

  const dateRange = useMemo(
    () => computeRange(period, customStart, customEnd),
    [period, customStart, customEnd]
  );

  const filteredSales = useMemo(() => {
    if (!currentUser) return [];
    if (isAdminViewer) {
      const summary =
        ReportService.getFinancialSummary(dateRange, { shopId: effectiveShopFilter }, currentUser) ||
        {};
      return ((summary as any).filteredSales || []) as any[];
    }
    const allowedShopIds = new Set(shops.map((s: any) => s.id));
    return (dbState.sales || []).filter(sale => {
      if (!sale || sale.status === 'VOIDED') return false;
      if (effectiveShopFilter !== 'ALL') {
        if (sale.shopId !== effectiveShopFilter) return false;
      } else if (allowedShopIds.size > 0 && sale.shopId && !allowedShopIds.has(sale.shopId)) {
        return false;
      }
      return isSaleInDateRange(sale, dateRange.from, dateRange.to);
    });
  }, [isAdminViewer, currentUser, dateRange, effectiveShopFilter, shops, dbState]);

  const winnersData = useMemo(() => {
    const byAssistant = new Map<
      string,
      {
        key: string;
        assistantName: string;
        sellers: Set<string>;
        shops: Set<string>;
        orders: number;
        itemsSold: number;
        totalSales: number;
        totalProfit: number;
      }
    >();

    for (const sale of filteredSales) {
      if (sale.status === 'VOIDED') continue;
      const rawAssistant = (sale.assistantName || '').trim();
      if (!rawAssistant) continue;
      const key = rawAssistant.toLowerCase();
      if (!byAssistant.has(key)) {
        byAssistant.set(key, {
          key,
          assistantName: rawAssistant,
          sellers: new Set<string>(),
          shops: new Set<string>(),
          orders: 0,
          itemsSold: 0,
          totalSales: 0,
          totalProfit: 0,
        });
      }
      const rec = byAssistant.get(key)!;
      if (sale.sellerName) rec.sellers.add(sale.sellerName);
      if (sale.shopName) rec.shops.add(sale.shopName);
      const saleUnits = (sale.items || []).reduce(
        (sum: number, it: any) => sum + Number(it.quantity || 0),
        0
      );
      rec.orders += 1;
      rec.itemsSold += saleUnits;
      rec.totalSales += Number(sale.total || 0);
      rec.totalProfit += Number(sale.grossProfit || 0);
    }

    const allAssistants = Array.from(byAssistant.values()).map(r => {
      const safeUnits = Number(r.itemsSold.toFixed(2));
      const safeProfit = Number(r.totalProfit.toFixed(2));
      const faidaProgress = computeTargetProgress(safeProfit, targets.faidaTarget);
      const unitProgress = computeTargetProgress(safeUnits, targets.unitTarget);
      const prizeWon =
        (faidaProgress.won ? targets.faidaPrize : 0) +
        (unitProgress.won ? targets.unitPrize : 0);

      return {
        key: r.key,
        assistantName: r.assistantName,
        sellersLabel: Array.from(r.sellers).join(', ') || 'Seller',
        shopsLabel: Array.from(r.shops).join(', '),
        orders: r.orders,
        itemsSold: safeUnits,
        totalSales: Number(r.totalSales.toFixed(2)),
        totalProfit: safeProfit,
        faidaProgress,
        unitProgress,
        wonFaida: faidaProgress.won,
        wonUnits: unitProgress.won,
        totalPrizeWon: Number(prizeWon.toFixed(2)),
      };
    });

    const faidaWinners = allAssistants
      .filter(a => a.wonFaida)
      .sort((a, b) => b.totalProfit - a.totalProfit || b.totalSales - a.totalSales);

    const unitWinners = allAssistants
      .filter(a => a.wonUnits)
      .sort((a, b) => b.itemsSold - a.itemsSold || b.orders - a.orders);

    const combinedWinners = allAssistants
      .filter(a => a.wonFaida || a.wonUnits)
      .sort(
        (a, b) =>
          b.totalPrizeWon - a.totalPrizeWon ||
          b.totalProfit - a.totalProfit ||
          b.itemsSold - a.itemsSold
      );

    const totalPayout = Number(
      (faidaWinners.length * targets.faidaPrize + unitWinners.length * targets.unitPrize).toFixed(2)
    );

    return {
      faidaWinners,
      unitWinners,
      combinedWinners,
      totalPayout,
    };
  }, [filteredSales, targets.faidaTarget, targets.faidaPrize, targets.unitTarget, targets.unitPrize]);

  if (!currentUser) return null;

  const selectedShopName =
    effectiveShopFilter === 'ALL'
      ? !platformAdmin
        ? shops.length === 1
          ? shops[0].name
          : shopAdmin
            ? 'All Managed Shops'
            : 'All Assigned Shops'
        : 'All Shops'
      : shops.find((s: any) => s.id === effectiveShopFilter)?.name || 'Unknown';

  const hasAnyTarget = targets.faidaTarget > 0 || targets.unitTarget > 0;
  const backTab = isAdminViewer ? 'reports' : 'assistant_ranking';

  const baseList =
    categoryFilter === 'FAIDA'
      ? winnersData.faidaWinners
      : categoryFilter === 'UNITS'
        ? winnersData.unitWinners
        : winnersData.combinedWinners;

  const q = search.trim().toLowerCase();
  const visibleWinners = q
    ? baseList.filter(
        w =>
          w.assistantName.toLowerCase().includes(q) ||
          w.sellersLabel.toLowerCase().includes(q) ||
          w.shopsLabel.toLowerCase().includes(q)
      )
    : baseList;

  return (
    <div
      id="prize-winners-view"
      className="flex-1 p-3.5 sm:p-6 bg-slate-950 text-slate-100 overflow-y-auto space-y-4 pb-24 sm:pb-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 pb-4 border-b border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab(backTab)}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:bg-slate-700 border border-slate-800 text-slate-300 hover:text-white transition shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                  Prize Winners
                </h2>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {selectedShopName} ·{' '}
                {dateRange.from && dateRange.to
                  ? `${dateRange.from} → ${dateRange.to}`
                  : dateRange.from || dateRange.to || 'All Dates'}
              </p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono shrink-0">
            {winnersData.combinedWinners.length}{' '}
            {winnersData.combinedWinners.length === 1 ? 'Winner' : 'Winners'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {!( !platformAdmin && shops.length <= 1 ) && (
            <select
              value={effectiveShopFilter}
              onChange={e => setShopFilter(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
            >
              <option value="ALL">
                {platformAdmin
                  ? 'All Shops Combined'
                  : shopAdmin
                    ? 'All Managed Shops'
                    : 'All Assigned Shops'}
              </option>
              {shops.map((s: any) => (
                <option key={s.id} value={s.id}>
                  🏪 {s.name}
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
            {(
              [
                { id: 'today', label: 'Day' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`py-2 rounded-lg transition ${
                  period === p.id
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {period === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2">
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <input
                type="date"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
                className="bg-transparent text-[11px] text-white w-full focus:outline-none font-mono"
                aria-label="Custom start date"
              />
            </div>
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2">
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <input
                type="date"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
                className="bg-transparent text-[11px] text-white w-full focus:outline-none font-mono"
                aria-label="Custom end date"
              />
            </div>
          </div>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
            Total Winners
          </div>
          <div className="text-lg font-black font-mono text-white mt-0.5">
            {winnersData.combinedWinners.length}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-900 border border-emerald-500/30 p-3">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
            Total Prizes Won
          </div>
          <div className="text-base sm:text-lg font-black font-mono text-emerald-400 mt-0.5 truncate">
            {formatCurrency(winnersData.totalPayout, settings.currencySymbol)}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-900 border border-amber-500/30 p-3">
          <div className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
            Faida Winners
          </div>
          <div className="text-lg font-black font-mono text-amber-300 mt-0.5">
            {winnersData.faidaWinners.length}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-900 border border-emerald-500/30 p-3">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
            Units Winners
          </div>
          <div className="text-lg font-black font-mono text-emerald-300 mt-0.5">
            {winnersData.unitWinners.length}
          </div>
        </div>
      </div>

      {/* Active Challenge Rules */}
      {!hasAnyTarget ? (
        <div className="rounded-2xl bg-slate-900 border border-dashed border-slate-700 p-6 text-center space-y-2">
          <Gift className="w-9 h-9 text-amber-400/70 mx-auto" />
          <div className="text-sm font-bold text-white">No Prize Targets Configured</div>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {isAdminViewer
              ? 'Set Faida or Units targets from Assistant Rankings in Reports to automatically track prize winners.'
              : 'Once Admin configures prize targets, winners will appear here automatically.'}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab(backTab)}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isAdminViewer ? 'Back to Reports' : 'Back to Rankings'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Category Filter Tabs */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs font-bold">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`py-2 rounded-lg transition ${
                categoryFilter === 'ALL'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({winnersData.combinedWinners.length})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('FAIDA')}
              className={`py-2 rounded-lg transition truncate px-1 ${
                categoryFilter === 'FAIDA'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Faida ({winnersData.faidaWinners.length})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('UNITS')}
              className={`py-2 rounded-lg transition truncate px-1 ${
                categoryFilter === 'UNITS'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Units ({winnersData.unitWinners.length})
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search winning assistant or seller..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          {/* Winners List */}
          {visibleWinners.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl py-12 px-4 text-center space-y-2">
              <Award className="w-9 h-9 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-300">
                No prize winners yet in this period
              </div>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Assistants appear here automatically once they hit a configured Faida or Units target.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleWinners.map((w, idx) => (
                <div
                  key={w.key}
                  className="rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-950/20 via-slate-900 to-slate-900 p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 text-slate-950 font-black text-sm font-mono flex items-center justify-center shrink-0">
                        #{idx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-extrabold text-white truncate">
                          {w.assistantName}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          Seller: {w.sellersLabel}
                          {w.shopsLabel ? ` · ${w.shopsLabel}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                        Prize Won
                      </div>
                      <div className="text-sm sm:text-base font-black font-mono text-emerald-400">
                        {w.totalPrizeWon > 0
                          ? formatCurrency(w.totalPrizeWon, settings.currencySymbol)
                          : 'Target Hit'}
                      </div>
                    </div>
                  </div>

                  {/* Category Winner Badges (hide raw profit/sales from non-admin sellers) */}
                  <div className="flex flex-wrap items-center gap-2">
                    {w.wonFaida && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                        <Trophy className="w-3 h-3 text-amber-400" />
                        <span>
                          BINGWA WA FAIDA
                          {isAdminViewer
                            ? ` (+${formatCurrency(w.totalProfit, settings.currencySymbol)})`
                            : ''}
                          {targets.faidaPrize > 0
                            ? ` · ${formatCurrency(targets.faidaPrize, settings.currencySymbol)}`
                            : ''}
                        </span>
                      </span>
                    )}
                    {w.wonUnits && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold">
                        <Target className="w-3 h-3 text-emerald-400" />
                        <span>
                          ALIYEUZA VITU VINGI ({w.itemsSold.toLocaleString()} units)
                          {targets.unitPrize > 0
                            ? ` · ${formatCurrency(targets.unitPrize, settings.currencySymbol)}`
                            : ''}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/80">
                    <span>
                      {w.orders} {w.orders === 1 ? 'order' : 'orders'} ·{' '}
                      {w.itemsSold.toLocaleString()} units
                      {isAdminViewer
                        ? ` · Sales ${formatCurrency(w.totalSales, settings.currencySymbol)}`
                        : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-bold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Qualified</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
