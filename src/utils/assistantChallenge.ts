import { AssistantPrizeHistoryEntry, BusinessSettings } from '../types';
import { extractSaleDateYMD, getLocalYMD, getSaleAccountingDate } from './saleDate';

export type { AssistantPrizeHistoryEntry };

export interface AssistantTargets {
  faidaTarget: number;
  faidaPrize: number;
  unitTarget: number;
  unitPrize: number;
}

export interface TargetProgress {
  hasTarget: boolean;
  pct: number;
  cyclePct: number;
  barWidth: number;
  remaining: number;
  remainingToNext: number;
  milestonesHit: number;
  earnedPrize: number;
  won: boolean;
}

export interface AssistantDailyWinEntry {
  date: string;
  wonFaida: boolean;
  wonUnits: boolean;
  faidaMilestones: number;
  unitMilestones: number;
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

function hasAnyScalarTargetField(settings?: Partial<BusinessSettings> | null): boolean {
  const s: any = settings || {};
  return (
    s.assistantFaidaTarget !== undefined ||
    s.assistant_faida_target !== undefined ||
    s.assistantFaidaPrize !== undefined ||
    s.assistant_faida_prize !== undefined ||
    s.assistantUnitTarget !== undefined ||
    s.assistant_unit_target !== undefined ||
    s.assistantUnitPrize !== undefined ||
    s.assistant_unit_prize !== undefined
  );
}

function getAssistantPrizeUpdatedAt(settings?: Partial<BusinessSettings> | null): string | undefined {
  const s: any = settings || {};
  const raw =
    s.assistantPrizeUpdatedAt !== undefined
      ? s.assistantPrizeUpdatedAt
      : s.assistant_prize_updated_at;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return undefined;
}

function normalizeHistoryDate(rawDate: unknown): string | null {
  if (typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (YMD_RE.test(trimmed)) return trimmed;
  const extracted = extractSaleDateYMD(trimmed);
  return extracted && YMD_RE.test(extracted) ? extracted : null;
}

/**
 * Parses assistant prize history from either:
 *  - Canonical array format (computer app & live Cloudflare D1):
 *    [{ effectiveDate: "YYYY-MM-DD", faidaTarget, faidaPrize, unitTarget, unitPrize, updatedAt }]
 *  - Legacy keyed-object format:
 *    { "YYYY-MM-DD": { faidaTarget, faidaPrize, unitTarget, unitPrize, updatedAt } }
 * Preserves zero-entries so clearing targets on a date explicitly disables prizes from that date onward.
 * Returns entries deduplicated by effectiveDate and sorted ascending.
 */
export function sanitizeAssistantPrizeHistory(
  input: unknown
): AssistantPrizeHistoryEntry[] {
  if (!input) return [];

  let parsed: any = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }

  if (!parsed || typeof parsed !== 'object') return [];

  const byDate = new Map<string, AssistantPrizeHistoryEntry>();

  const putEntry = (dateKey: string, v: any) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return;
    const effectiveDate = normalizeHistoryDate(dateKey);
    if (!effectiveDate) return;

    const entry: AssistantPrizeHistoryEntry = {
      effectiveDate,
      faidaTarget: toSafeNonNegative(
        v.faidaTarget !== undefined ? v.faidaTarget : v.faida_target
      ),
      faidaPrize: toSafeNonNegative(
        v.faidaPrize !== undefined ? v.faidaPrize : v.faida_prize
      ),
      unitTarget: toSafeNonNegative(
        v.unitTarget !== undefined ? v.unitTarget : v.unit_target
      ),
      unitPrize: toSafeNonNegative(
        v.unitPrize !== undefined ? v.unitPrize : v.unit_prize
      ),
    };

    const rawUpdated = v.updatedAt !== undefined ? v.updatedAt : v.updated_at;
    if (typeof rawUpdated === 'string' && rawUpdated.trim()) {
      entry.updatedAt = rawUpdated.trim();
    }

    const existing = byDate.get(effectiveDate);
    if (!existing) {
      byDate.set(effectiveDate, entry);
      return;
    }

    // If duplicate date exists, keep the one with newer updatedAt (or latest in sequence)
    if (existing.updatedAt && entry.updatedAt) {
      if (entry.updatedAt >= existing.updatedAt) {
        byDate.set(effectiveDate, entry);
      }
    } else {
      byDate.set(effectiveDate, entry);
    }
  };

  if (Array.isArray(parsed)) {
    let count = 0;
    for (const item of parsed) {
      if (count >= 1000) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rawDate =
        item.effectiveDate ?? item.effective_date ?? item.date ?? item.day;
      putEntry(String(rawDate || ''), item);
      count += 1;
    }
  } else {
    let count = 0;
    for (const [rawKey, rawVal] of Object.entries(parsed)) {
      if (count >= 1000) break;
      putEntry(rawKey, rawVal);
      count += 1;
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.effectiveDate.localeCompare(b.effectiveDate)
  );
}

/**
 * Upserts an effectiveDate rule into a canonical sorted prize history array.
 */
export function upsertAssistantPrizeHistory(
  existing: unknown,
  entry: AssistantPrizeHistoryEntry
): AssistantPrizeHistoryEntry[] {
  const base = sanitizeAssistantPrizeHistory(existing);
  const normalizedDate = normalizeHistoryDate(entry.effectiveDate);
  if (!normalizedDate) return base;

  const cleanEntry: AssistantPrizeHistoryEntry = {
    effectiveDate: normalizedDate,
    faidaTarget: toSafeNonNegative(entry.faidaTarget),
    faidaPrize: toSafeNonNegative(entry.faidaPrize),
    unitTarget: toSafeNonNegative(entry.unitTarget),
    unitPrize: toSafeNonNegative(entry.unitPrize),
    ...(entry.updatedAt ? { updatedAt: entry.updatedAt } : {}),
  };

  const filtered = base.filter(item => item.effectiveDate !== normalizedDate);
  filtered.push(cleanEntry);
  return filtered.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
}

export function getAssistantPrizeHistory(
  settings?: Partial<BusinessSettings> | null
): AssistantPrizeHistoryEntry[] {
  const s: any = settings || {};
  const raw =
    s.assistantPrizeHistory !== undefined
      ? s.assistantPrizeHistory
      : s.assistant_prize_history;
  return sanitizeAssistantPrizeHistory(raw);
}

/**
 * Returns the prize rule active on a specific calendar day (YYYY-MM-DD),
 * matching the computer app's effectiveDate timeline:
 * - If assistantPrizeHistory has entries, uses the latest entry with effectiveDate <= dayYMD.
 * - Days BEFORE the earliest effectiveDate always return zeros (no retroactive prizes).
 * - Zero-entries (when admin cleared prizes) explicitly disable prizes from that effectiveDate onward.
 * - If no history exists yet (legacy DB), falls back to scalar settings only on/after assistantPrizeUpdatedAt
 *   (or today only if no timestamp exists).
 */
export function getAssistantPrizeRuleForDay(
  dayYMD: string,
  settings?: Partial<BusinessSettings> | null,
  todayYMD?: string
): AssistantTargets {
  const normalizedDay = normalizeHistoryDate(dayYMD);
  if (!normalizedDay) return { ...EMPTY_TARGETS };

  const effectiveToday =
    normalizeHistoryDate(todayYMD) || getLocalYMD(new Date());

  let timeline = getAssistantPrizeHistory(settings);
  const updatedAt = getAssistantPrizeUpdatedAt(settings);
  const scalar = getLegacyScalarTargets(settings);

  // If scalar settings were updated more recently than the last history entry
  // (e.g., from an older client that only sent scalar columns), reflect that change from its updated date.
  if (timeline.length > 0 && updatedAt && hasAnyScalarTargetField(settings)) {
    const lastEntry = timeline[timeline.length - 1];
    if (!lastEntry.updatedAt || updatedAt > lastEntry.updatedAt) {
      const updatedDate = normalizeHistoryDate(updatedAt);
      if (updatedDate) {
        timeline = upsertAssistantPrizeHistory(timeline, {
          effectiveDate: updatedDate,
          ...scalar,
          updatedAt,
        });
      }
    }
  }

  if (timeline.length > 0) {
    let matched: AssistantPrizeHistoryEntry | null = null;
    for (const entry of timeline) {
      if (entry.effectiveDate <= normalizedDay) {
        matched = entry;
      } else {
        break;
      }
    }
    if (!matched) {
      return { ...EMPTY_TARGETS };
    }
    return {
      faidaTarget: matched.faidaTarget,
      faidaPrize: matched.faidaPrize,
      unitTarget: matched.unitTarget,
      unitPrize: matched.unitPrize,
    };
  }

  // Legacy fallback when assistantPrizeHistory is completely empty
  if (scalar.faidaTarget > 0 || scalar.unitTarget > 0) {
    const fallbackStartDate = (updatedAt && normalizeHistoryDate(updatedAt)) || effectiveToday;
    if (normalizedDay >= fallbackStartDate) {
      return scalar;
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
  const targetDate = normalizeHistoryDate(dateYMD) || today;
  return getAssistantPrizeRuleForDay(targetDate, settings, today);
}

/**
 * Returns the currently active prize targets (today's active rule, falling back to scalar settings).
 */
export function getAssistantTargets(
  settings?: Partial<BusinessSettings> | null
): AssistantTargets {
  const today = getLocalYMD(new Date());
  const history = getAssistantPrizeHistory(settings);
  if (history.length > 0) {
    const todayRule = getAssistantPrizeRuleForDay(today, settings, today);
    if (
      todayRule.faidaTarget > 0 ||
      todayRule.faidaPrize > 0 ||
      todayRule.unitTarget > 0 ||
      todayRule.unitPrize > 0
    ) {
      return todayRule;
    }
    // If todayRule is all zeros because admin cleared prizes today, respect that
    const latest = history[history.length - 1];
    if (latest.effectiveDate <= today) {
      return todayRule;
    }
  }
  return getLegacyScalarTargets(settings);
}

/**
 * Returns true if any prize (target > 0 && prize > 0) is configured either today or on any recorded historical day.
 */
export function hasAnyConfiguredPrize(
  settings?: Partial<BusinessSettings> | null
): boolean {
  const active = getAssistantTargets(settings);
  if (
    (active.faidaTarget > 0 && active.faidaPrize > 0) ||
    (active.unitTarget > 0 && active.unitPrize > 0)
  ) {
    return true;
  }

  const history = getAssistantPrizeHistory(settings);
  return history.some(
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
  const dates = history
    .filter(cfg => {
      if (cfg.faidaTarget <= 0 && cfg.unitTarget <= 0) return false;
      if (fromYMD && YMD_RE.test(fromYMD) && cfg.effectiveDate < fromYMD) return false;
      if (toYMD && YMD_RE.test(toYMD) && cfg.effectiveDate > toYMD) return false;
      return true;
    })
    .map(cfg => cfg.effectiveDate);

  if (history.length === 0) {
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

/**
 * Computes repeatable milestone progress toward a target and optional prize per milestone.
 * Every full target reached adds another milestone (e.g., 2× target = 2× prize).
 */
export function computeTargetProgress(
  currentValue: number,
  target: number,
  prizePerMilestone: number = 0
): TargetProgress {
  const safeTarget = toSafeNonNegative(target);
  const safePrize = toSafeNonNegative(prizePerMilestone);
  if (safeTarget <= 0) {
    return {
      hasTarget: false,
      pct: 0,
      cyclePct: 0,
      barWidth: 0,
      remaining: 0,
      remainingToNext: 0,
      milestonesHit: 0,
      earnedPrize: 0,
      won: false,
    };
  }

  const safeCurrent = Math.max(0, Number(currentValue) || 0);
  const milestonesHit = Math.floor((safeCurrent + 1e-9) / safeTarget);
  const won = milestonesHit > 0;
  const earnedPrize = Number((milestonesHit * safePrize).toFixed(2));

  const cycleRemainderRaw = safeCurrent - milestonesHit * safeTarget;
  const cycleRemainder =
    cycleRemainderRaw <= 1e-6 ? 0 : Number(cycleRemainderRaw.toFixed(2));
  const cyclePct =
    cycleRemainder <= 0
      ? 0
      : Math.min(99, Math.max(0, Math.floor(((cycleRemainder + 1e-9) / safeTarget) * 100)));

  const remainingToNext =
    cycleRemainder <= 0
      ? safeTarget
      : Number(Math.max(0, safeTarget - cycleRemainder).toFixed(2));

  if (won) {
    const pct = Math.max(100, Math.floor(((safeCurrent + 1e-9) / safeTarget) * 100));
    return {
      hasTarget: true,
      pct,
      cyclePct,
      barWidth: 100,
      remaining: 0,
      remainingToNext,
      milestonesHit,
      earnedPrize,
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
    cyclePct: pct,
    barWidth,
    remaining,
    remainingToNext: remaining,
    milestonesHit: 0,
    earnedPrize: 0,
    won: false,
  };
}

/**
 * Evaluates assistant prize wins day-by-day.
 * - A prize is ONLY calculated on dates that explicitly have a configured prize rule.
 * - On each prize day, ONLY the #1 ranked assistant in each category wins,
 *   and every full target milestone reached multiplies the prize.
 * - Days with no configured prize are completely skipped so weekly/monthly/custom totals and win counts are exact.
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
    const dayRecs = Array.from(byDate.get(dateYMD)!.values()).map(r => ({
      ...r,
      safeProfit: Number(r.totalProfit.toFixed(2)),
      safeUnits: Number(r.itemsSold.toFixed(2)),
      safeSales: Number(r.totalSales.toFixed(2)),
    }));

    // Only #1 in BINGWA WA FAIDA (Profit -> Sales -> Orders -> Name) wins Faida prize
    const topFaida = [...dayRecs]
      .filter(a => a.orders > 0)
      .sort(
        (a, b) =>
          b.safeProfit - a.safeProfit ||
          b.safeSales - a.safeSales ||
          b.orders - a.orders ||
          a.assistantName.localeCompare(b.assistantName)
      )[0];

    // Only #1 in ALIYEUZA VITU VINGI (Units -> Orders -> Sales -> Profit -> Name) wins Unit prize
    const topUnits = [...dayRecs]
      .filter(a => a.safeUnits > 0)
      .sort(
        (a, b) =>
          b.safeUnits - a.safeUnits ||
          b.orders - a.orders ||
          b.safeSales - a.safeSales ||
          b.safeProfit - a.safeProfit ||
          a.assistantName.localeCompare(b.assistantName)
      )[0];

    const faidaWinnerKey =
      topFaida && dayTargets.faidaTarget > 0 && dayTargets.faidaPrize > 0
        ? topFaida.key
        : null;
    const unitWinnerKey =
      topUnits && dayTargets.unitTarget > 0 && dayTargets.unitPrize > 0
        ? topUnits.key
        : null;

    for (const dayRec of dayRecs) {
      const faidaProg =
        faidaWinnerKey === dayRec.key
          ? computeTargetProgress(dayRec.safeProfit, dayTargets.faidaTarget, dayTargets.faidaPrize)
          : null;
      const unitProg =
        unitWinnerKey === dayRec.key
          ? computeTargetProgress(dayRec.safeUnits, dayTargets.unitTarget, dayTargets.unitPrize)
          : null;

      const faidaMilestones = faidaProg ? faidaProg.milestonesHit : 0;
      const unitMilestones = unitProg ? unitProg.milestonesHit : 0;
      const wonFaida = faidaMilestones > 0;
      const wonUnits = unitMilestones > 0;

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
      acc.itemsSold += dayRec.safeUnits;
      acc.totalSales += dayRec.safeSales;
      acc.totalProfit += dayRec.safeProfit;

      const dayFaidaPrize = faidaProg ? faidaProg.earnedPrize : 0;
      const dayUnitPrize = unitProg ? unitProg.earnedPrize : 0;
      const dayTotalPrize = Number((dayFaidaPrize + dayUnitPrize).toFixed(2));

      if (wonFaida) {
        acc.faidaWinsCount += faidaMilestones;
        acc.faidaPrizeTotal = Number((acc.faidaPrizeTotal + dayFaidaPrize).toFixed(2));
      }
      if (wonUnits) {
        acc.unitWinsCount += unitMilestones;
        acc.unitPrizeTotal = Number((acc.unitPrizeTotal + dayUnitPrize).toFixed(2));
      }

      acc.winHistory.push({
        date: dateYMD,
        wonFaida,
        wonUnits,
        faidaMilestones,
        unitMilestones,
        faidaPrize: dayFaidaPrize,
        unitPrize: dayUnitPrize,
        totalPrize: dayTotalPrize,
        faidaTarget: dayTargets.faidaTarget,
        unitTarget: dayTargets.unitTarget,
        profit: dayRec.safeProfit,
        units: dayRec.safeUnits,
        orders: dayRec.orders,
        totalSales: dayRec.safeSales,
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
