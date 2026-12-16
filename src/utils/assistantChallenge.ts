import { BusinessSettings } from '../types';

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

function toSafeNonNegative(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Number(n.toFixed(2));
}

export function getAssistantTargets(
  settings?: Partial<BusinessSettings> | null
): AssistantTargets {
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
