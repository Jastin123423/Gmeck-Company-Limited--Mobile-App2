import { AssistantPrizeDayConfig, BusinessSettings } from '../types';
import { getLocalYMD, getSaleAccountingDate } from './saleDate';

export interface AssistantTargets {
  faidaTarget: number;
  faidaPrize: number;
  unitTarget: number;
  unitPrize: number;
}

export interface TargetProgress {
  hasTarget: boolean;
  pct: number;
  barWidth: number;
  remaining: number;
  won: boolean;
}

export interface AssistantDailyWinEntry {
  date: string;
  wonFaida: boolean;
  wonUnits: boolean;
  faidaPrize: number;
  unitPrize: number;
  totalPrize: number;
  faidaTarget: number;
  unitTarget: number;
  profit: number;
  units: number;
  orders: number;
  totalSales: number;
}

export interface AssistantPrizeWinSummary {
  key: string;
  assistantName: string;
  sellersLabel: string;
  shopsLabel: string;
  orders: number;
  itemsSold: number;
  totalSales: number;
  totalProfit: number;
  faidaWinsCount: number;
  unitWinsCount: number;
  totalWinsCount: number;
  winningDaysCount: number;
  faidaPrizeTotal: number;
  unitPrizeTotal: number;
  totalPrizeWon: number;
  wonFaida: boolean;
  wonUnits: boolean;
  winHistory: AssistantDailyWinEntry[];
}

export interface EvaluatedPrizeWinsResult {
  byAssistantMap: Map<string, AssistantPrizeWinSummary>;
  faidaWinners: AssistantPrizeWinSummary[];
  unitWinners: AssistantPrizeWinSummary[];
  combinedWinners: AssistantPrizeWinSummary[];
  totalPayout: number;
  totalFaidaWins: number;
  totalUnitWins: number;
  totalWinsCount: number;
  configuredPrizeDates: string[];
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

const EMPTY_TARGETS: AssistantTargets = {
  faidaTarget: 0,
  faidaPrize: 0,
  unitTarget: 0,
  unitPrize: 0,
};

function toSafeNonNegative(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Number(n.toFixed(2));
}

function getLegacyScalarTargets(settings?: Partial<BusinessSettings> | null): AssistantTargets {
  const s: any = settings || {};
  return {
    faidaTarget: toSafeNonNegative(
      s.assistantFaidaTarget !== undefined
        ? s.assistantFaidaTarget
        : s.assistant_faida_target
    ),
    faidaPrize: toSafeNonNegative(
      s.assistantFaidaPrize !== undefined
        ? s.assistantFaidaPrize
        : s.assistant_faida_prize
    ),
    unitTarget: toSafeNonNegative(
      s.assistantUnitTarget !== undefined
        ? s.assistantUnitTarget
        : s.assistant_unit_target
    ),
    unitPrize: toSafeNonNegative(
      s.assistantUnitPrize !== undefined
        ? s.assistantUnitPrize
        : s.assistant_unit_prize
    ),
  };
}

export function sanitizeAssistantPrizeHistory(
  input: unknown,
  options?: { keepEmptyEntries?: boolean }
): Record<string, AssistantPrizeDayConfig> {
  const clean: Record<string, AssistantPrizeDayConfig> = {};
  if (!input) return clean;

  let obj: any = input;
  if (typeof input === 'string') {
    try {
      obj = JSON.parse(input);
    } catch {
      return clean;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return clean;

  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(obj)) {
    if (count >= 1000) break;
    const dateKey = String(rawKey || '').trim();
    if (!YMD_RE.test(dateKey)) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;

    const v: any = rawVal;
    const faidaTarget = toSafeNonNegative(
      v.faidaTarget !== undefined ? v.faidaTarget : v.faida_target
    );
    const faidaPrize = toSafeNonNegative(
      v.faidaPrize !== undefined ? v.faidaPrize : v.faida_prize
    );
    const unitTarget = toSafeNonNegative(
      v.unitTarget !== undefined ? v.unitTarget : v.unit_target
    );
    const unitPrize = toSafeNonNegative(
      v.unitPrize !== undefined ? v.unitPrize : v.unit_prize
    );

    if (!options?.keepEmptyEntries && faidaTarget <= 0 && unitTarget <= 0) {
      continue;
    }

    const entry: AssistantPrizeDayConfig = {
      faidaTarget,
      faidaPrize,
      unitTarget,
      unitPrize,
    };
    if (typeof v.updatedAt === 'string' && v.updatedAt.trim()) {
      entry.updatedAt = v.updatedAt.trim();
    }
    clean[dateKey] = entry;
    count += 1;
  }

  return clean;
}

export function getAssistantPrizeHistory(
  settings?: Partial<BusinessSettings> | null
): Record<string, AssistantPrizeDayConfig> {
  const s: any = settings || {};
  const raw =
    s.assistantPrizeHistory !== undefined
      ? s.assistantPrizeHistory
      : s.assistant_prize_history;
  return sanitizeAssistantPrizeHistory(raw);
}

/**
 * Returns the prize rule attached strictly to a specific calendar day (YYYY-MM-DD).
 * - If assistantPrizeHistory has an entry for dayYMD, returns that exact day's targets & prizes.
 * - If assistantPrizeHistory has NO entries at all (legacy settings before history was recorded)
 *   AND dayYMD === todayYMD, falls back to the scalar settings for today only (never past days).
 * - For any date with no prize set, returns all zeros so no prize is ever calculated on that day.
 */
export function getAssistantPrizeRuleForDay(
  dayYMD: string,
  settings?: Partial<BusinessSettings> | null,
  todayYMD?: string
): AssistantTargets {
  const normalizedDay = dayYMD && YMD_RE.test(dayYMD) ? dayYMD : '';
  if (!normalizedDay) return { ...EMPTY_TARGETS };

  const history = getAssistantPrizeHistory(settings);
  const entry = history[normalizedDay];
  if (entry && (entry.faidaTarget > 0 || entry.unitTarget > 0)) {
    return {
      faidaTarget: entry.faidaTarget,
      faidaPrize: entry.faidaPrize,
      unitTarget: entry.unitTarget,
      unitPrize: entry.unitPrize,
    };
  }

  const effectiveToday =
    todayYMD && YMD_RE.test(todayYMD) ? todayYMD : getLocalYMD(new Date());
  if (Object.keys(history).length === 0 && normalizedDay === effectiveToday) {
    const legacy = getLegacyScalarTargets(settings);
    if (legacy.faidaTarget > 0 || legacy.unitTarget > 0) {
      return legacy;
    }
  }

  return { ...EMPTY_TARGETS };
}

/**
 * Alias for getting a specific date's assistant targets.
 */
export function getAssistantTargetsForDate(
  settings?: Partial<BusinessSettings> | null,
  dateYMD?: string
): AssistantTargets {
  const today = getLocalYMD(new Date());
  const targetDate = dateYMD && YMD_RE.test(dateYMD) ? dateYMD : today;
  return getAssistantPrizeRuleForDay(targetDate, settings, today);
}

/**
 * Returns today's configured prize targets (strictly attached to today's local date).
 */
export function getAssistantTargets(
  settings?: Partial<BusinessSettings> | null
): AssistantTargets {
  const today = getLocalYMD(new Date());
  return getAssistantPrizeRuleForDay(today, settings, today);
}

/**
 * Returns true if any prize (target > 0 && prize > 0) is configured either today or on any recorded historical day.
 */
export function hasAnyConfiguredPrize(
  settings?: Partial<BusinessSettings> | null
): boolean {
  const today = getLocalYMD(new Date());
  const todayRule = getAssistantPrizeRuleForDay(today, settings, today);
  if (
    (todayRule.faidaTarget > 0 && todayRule.faidaPrize > 0) ||
    (todayRule.unitTarget > 0 && todayRule.unitPrize > 0)
  ) {
    return true;
  }

  const history = getAssistantPrizeHistory(settings);
  return Object.values(history).some(
    cfg =>
      (cfg.faidaTarget > 0 && cfg.faidaPrize > 0) ||
      (cfg.unitTarget > 0 && cfg.unitPrize > 0)
  );
}

/**
 * Returns sorted YYYY-MM-DD dates within [fromYMD, toYMD] that have an active prize target configured.
 */
export function getConfiguredPrizeDatesInRange(
  settings?: Partial<BusinessSettings> | null,
  fromYMD?: string,
  toYMD?: string
): string[] {
  const history = getAssistantPrizeHistory(settings);
  const dates = Object.keys(history).filter(dateYMD => {
    const cfg = history[dateYMD];
    if (!cfg || (cfg.faidaTarget <= 0 && cfg.unitTarget <= 0)) return false;
    if (fromYMD && YMD_RE.test(fromYMD) && dateYMD < fromYMD) return false;
    if (toYMD && YMD_RE.test(toYMD) && dateYMD > toYMD) return false;
    return true;
  });

  if (Object.keys(history).length === 0) {
    const today = getLocalYMD(new Date());
    const legacy = getLegacyScalarTargets(settings);
    const inRange =
      (!fromYMD || !YMD_RE.test(fromYMD) || today >= fromYMD) &&
      (!toYMD || !YMD_RE.test(toYMD) || today <= toYMD);
    if (inRange && (legacy.faidaTarget > 0 || legacy.unitTarget > 0)) {
      dates.push(today);
    }
  }

  return dates.sort((a, b) => b.localeCompare(a));
}

export function computeTargetProgress(
  currentValue: number,
  target: number
): TargetProgress {
  const safeTarget = toSafeNonNegative(target);
  if (safeTarget <= 0) {
    return {
      hasTarget: false,
      pct: 0,
      barWidth: 0,
      remaining: 0,
      won: false,
    };
  }

  const safeCurrent = Math.max(0, Number(currentValue) || 0);
  const won = safeCurrent >= safeTarget;
  if (won) {
    return {
      hasTarget: true,
      pct: 100,
      barWidth: 100,
      remaining: 0,
      won: true,
    };
  }

  const rawPct = (safeCurrent / safeTarget) * 100;
  const pct = Math.min(99, Math.max(0, Math.floor(rawPct)));
  const barWidth =
    safeCurrent > 0 ? Math.max(3, Math.min(99, Math.round(rawPct))) : 0;
  const remaining = Number(Math.max(0, safeTarget - safeCurrent).toFixed(2));

  return {
    hasTarget: true,
    pct,
    barWidth,
    remaining,
    won: false,
  };
}

/**
 * Evaluates assistant prize wins day-by-day.
 * A prize is ONLY calculated on dates that explicitly have a configured prize rule.
 * Days with no configured prize are completely skipped so weekly/monthly/custom totals and win counts are exact.
 */
export function evaluateAssistantPrizeWins(
  sales: any[],
  settings?: Partial<BusinessSettings> | null,
  dateRange?: { from?: string; to?: string }
): EvaluatedPrizeWinsResult {
  const todayYMD = getLocalYMD(new Date());
  const configuredPrizeDates = getConfiguredPrizeDatesInRange(
    settings,
    dateRange?.from,
    dateRange?.to
  );

  const byDate = new Map<
    string,
    Map<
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
    >
  >();

  for (const sale of sales || []) {
    if (!sale || sale.status === 'VOIDED') continue;
    const rawAssistant = (sale.assistantName || '').trim();
    if (!rawAssistant) continue;

    const saleDateYMD = getSaleAccountingDate(sale);
    const dayTargets = getAssistantPrizeRuleForDay(saleDateYMD, settings, todayYMD);
    if (dayTargets.faidaTarget <= 0 && dayTargets.unitTarget <= 0) continue;

    if (!byDate.has(saleDateYMD)) {
      byDate.set(saleDateYMD, new Map());
    }
    const dayMap = byDate.get(saleDateYMD)!;
    const key = rawAssistant.toLowerCase();

    if (!dayMap.has(key)) {
      dayMap.set(key, {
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

    const rec = dayMap.get(key)!;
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

  const winnerAccum = new Map<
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
      faidaWinsCount: number;
      unitWinsCount: number;
      faidaPrizeTotal: number;
      unitPrizeTotal: number;
      winHistory: AssistantDailyWinEntry[];
    }
  >();

  const sortedDates = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));

  for (const dateYMD of sortedDates) {
    const dayTargets = getAssistantPrizeRuleForDay(dateYMD, settings, todayYMD);
    const dayMap = byDate.get(dateYMD)!;

    for (const dayRec of dayMap.values()) {
      const safeProfit = Number(dayRec.totalProfit.toFixed(2));
      const safeUnits = Number(dayRec.itemsSold.toFixed(2));
      const safeSales = Number(dayRec.totalSales.toFixed(2));

      const wonFaida =
        dayTargets.faidaTarget > 0 &&
        dayTargets.faidaPrize > 0 &&
        safeProfit >= dayTargets.faidaTarget;
      const wonUnits =
        dayTargets.unitTarget > 0 &&
        dayTargets.unitPrize > 0 &&
        safeUnits >= dayTargets.unitTarget;

      if (!wonFaida && !wonUnits) continue;

      if (!winnerAccum.has(dayRec.key)) {
        winnerAccum.set(dayRec.key, {
          key: dayRec.key,
          assistantName: dayRec.assistantName,
          sellers: new Set<string>(),
          shops: new Set<string>(),
          orders: 0,
          itemsSold: 0,
          totalSales: 0,
          totalProfit: 0,
          faidaWinsCount: 0,
          unitWinsCount: 0,
          faidaPrizeTotal: 0,
          unitPrizeTotal: 0,
          winHistory: [],
        });
      }

      const acc = winnerAccum.get(dayRec.key)!;
      dayRec.sellers.forEach(s => acc.sellers.add(s));
      dayRec.shops.forEach(sh => acc.shops.add(sh));
      acc.orders += dayRec.orders;
      acc.itemsSold += safeUnits;
      acc.totalSales += safeSales;
      acc.totalProfit += safeProfit;

      const dayFaidaPrize = wonFaida ? dayTargets.faidaPrize : 0;
      const dayUnitPrize = wonUnits ? dayTargets.unitPrize : 0;
      const dayTotalPrize = Number((dayFaidaPrize + dayUnitPrize).toFixed(2));

      if (wonFaida) {
        acc.faidaWinsCount += 1;
        acc.faidaPrizeTotal = Number((acc.faidaPrizeTotal + dayFaidaPrize).toFixed(2));
      }
      if (wonUnits) {
        acc.unitWinsCount += 1;
        acc.unitPrizeTotal = Number((acc.unitPrizeTotal + dayUnitPrize).toFixed(2));
      }

      acc.winHistory.push({
        date: dateYMD,
        wonFaida,
        wonUnits,
        faidaPrize: dayFaidaPrize,
        unitPrize: dayUnitPrize,
        totalPrize: dayTotalPrize,
        faidaTarget: dayTargets.faidaTarget,
        unitTarget: dayTargets.unitTarget,
        profit: safeProfit,
        units: safeUnits,
        orders: dayRec.orders,
        totalSales: safeSales,
      });
    }
  }

  const byAssistantMap = new Map<string, AssistantPrizeWinSummary>();
  const allSummaries: AssistantPrizeWinSummary[] = [];

  for (const acc of winnerAccum.values()) {
    const totalWinsCount = acc.faidaWinsCount + acc.unitWinsCount;
    const totalPrizeWon = Number((acc.faidaPrizeTotal + acc.unitPrizeTotal).toFixed(2));
    const summary: AssistantPrizeWinSummary = {
      key: acc.key,
      assistantName: acc.assistantName,
      sellersLabel: Array.from(acc.sellers).join(', ') || 'Seller',
      shopsLabel: Array.from(acc.shops).join(', '),
      orders: acc.orders,
      itemsSold: Number(acc.itemsSold.toFixed(2)),
      totalSales: Number(acc.totalSales.toFixed(2)),
      totalProfit: Number(acc.totalProfit.toFixed(2)),
      faidaWinsCount: acc.faidaWinsCount,
      unitWinsCount: acc.unitWinsCount,
      totalWinsCount,
      winningDaysCount: acc.winHistory.length,
      faidaPrizeTotal: acc.faidaPrizeTotal,
      unitPrizeTotal: acc.unitPrizeTotal,
      totalPrizeWon,
      wonFaida: acc.faidaWinsCount > 0,
      wonUnits: acc.unitWinsCount > 0,
      winHistory: acc.winHistory.sort((a, b) => b.date.localeCompare(a.date)),
    };
    byAssistantMap.set(acc.key, summary);
    allSummaries.push(summary);
  }

  const faidaWinners = allSummaries
    .filter(a => a.faidaWinsCount > 0)
    .sort(
      (a, b) =>
        b.faidaPrizeTotal - a.faidaPrizeTotal ||
        b.faidaWinsCount - a.faidaWinsCount ||
        b.totalProfit - a.totalProfit ||
        b.totalSales - a.totalSales
    );

  const unitWinners = allSummaries
    .filter(a => a.unitWinsCount > 0)
    .sort(
      (a, b) =>
        b.unitPrizeTotal - a.unitPrizeTotal ||
        b.unitWinsCount - a.unitWinsCount ||
        b.itemsSold - a.itemsSold ||
        b.orders - a.orders
    );

  const combinedWinners = [...allSummaries].sort(
    (a, b) =>
      b.totalPrizeWon - a.totalPrizeWon ||
      b.totalWinsCount - a.totalWinsCount ||
      b.winningDaysCount - a.winningDaysCount ||
      a.assistantName.localeCompare(b.assistantName)
  );

  const totalPayout = Number(
    combinedWinners.reduce((sum, w) => sum + w.totalPrizeWon, 0).toFixed(2)
  );
  const totalFaidaWins = faidaWinners.reduce((sum, w) => sum + w.faidaWinsCount, 0);
  const totalUnitWins = unitWinners.reduce((sum, w) => sum + w.unitWinsCount, 0);

  return {
    byAssistantMap,
    faidaWinners,
    unitWinners,
    combinedWinners,
    totalPayout,
    totalFaidaWins,
    totalUnitWins,
    totalWinsCount: totalFaidaWins + totalUnitWins,
    configuredPrizeDates,
  };
}
