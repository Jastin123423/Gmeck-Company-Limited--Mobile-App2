// functions/api/settings.ts

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-ID',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(data: any, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function ensureSettingsFeatureColumns(db: any): Promise<{
  hasAssistant: boolean;
  hasCustomerDetails: boolean;
  hasCustomerDetailsByShop: boolean;
  hasAssistantFaidaTarget: boolean;
  hasAssistantFaidaPrize: boolean;
  hasAssistantUnitTarget: boolean;
  hasAssistantUnitPrize: boolean;
  hasAssistantPrizeHistory: boolean;
  hasAssistantPrizeUpdatedAt: boolean;
}> {
  let cols = new Set<string>();
  try {
    const info = await db.prepare('PRAGMA table_info(settings)').all();
    cols = new Set(
      (info?.results || []).map((c: any) => String(c.name || '').toLowerCase())
    );
  } catch {
    return {
      hasAssistant: false,
      hasCustomerDetails: false,
      hasCustomerDetailsByShop: false,
      hasAssistantFaidaTarget: false,
      hasAssistantFaidaPrize: false,
      hasAssistantUnitTarget: false,
      hasAssistantUnitPrize: false,
      hasAssistantPrizeHistory: false,
      hasAssistantPrizeUpdatedAt: false,
    };
  }

  const requiredCols: [string, string][] = [
    [
      'enable_sales_assistant',
      'ALTER TABLE settings ADD COLUMN enable_sales_assistant INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'enable_customer_details',
      'ALTER TABLE settings ADD COLUMN enable_customer_details INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'customer_details_by_shop',
      "ALTER TABLE settings ADD COLUMN customer_details_by_shop TEXT NOT NULL DEFAULT '{}'",
    ],
    [
      'assistant_faida_target',
      'ALTER TABLE settings ADD COLUMN assistant_faida_target REAL NOT NULL DEFAULT 0',
    ],
    [
      'assistant_faida_prize',
      'ALTER TABLE settings ADD COLUMN assistant_faida_prize REAL NOT NULL DEFAULT 0',
    ],
    [
      'assistant_unit_target',
      'ALTER TABLE settings ADD COLUMN assistant_unit_target REAL NOT NULL DEFAULT 0',
    ],
    [
      'assistant_unit_prize',
      'ALTER TABLE settings ADD COLUMN assistant_unit_prize REAL NOT NULL DEFAULT 0',
    ],
    [
      'assistant_prize_history',
      "ALTER TABLE settings ADD COLUMN assistant_prize_history TEXT NOT NULL DEFAULT '[]'",
    ],
    [
      'assistant_prize_updated_at',
      'ALTER TABLE settings ADD COLUMN assistant_prize_updated_at TEXT',
    ],
  ];

  let attemptedAlter = false;
  for (const [colName, ddl] of requiredCols) {
    if (!cols.has(colName)) {
      attemptedAlter = true;
      try {
        await db.prepare(ddl).run();
        cols.add(colName);
      } catch {
        // Ignore concurrent duplicate-column race; re-verified below
      }
    }
  }

  if (attemptedAlter) {
    try {
      const refreshed = await db.prepare('PRAGMA table_info(settings)').all();
      cols = new Set(
        (refreshed?.results || []).map((c: any) => String(c.name || '').toLowerCase())
      );
    } catch {
      // Keep cols set as detected
    }
  }

  return {
    hasAssistant: cols.has('enable_sales_assistant'),
    hasCustomerDetails: cols.has('enable_customer_details'),
    hasCustomerDetailsByShop: cols.has('customer_details_by_shop'),
    hasAssistantFaidaTarget: cols.has('assistant_faida_target'),
    hasAssistantFaidaPrize: cols.has('assistant_faida_prize'),
    hasAssistantUnitTarget: cols.has('assistant_unit_target'),
    hasAssistantUnitPrize: cols.has('assistant_unit_prize'),
    hasAssistantPrizeHistory: cols.has('assistant_prize_history'),
    hasAssistantPrizeUpdatedAt: cols.has('assistant_prize_updated_at'),
  };
}

const PRIZE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface PrizeHistoryEntry {
  effectiveDate: string;
  faidaTarget: number;
  faidaPrize: number;
  unitTarget: number;
  unitPrize: number;
  updatedAt?: string;
}

function sanitizeAssistantPrizeHistory(input: unknown): PrizeHistoryEntry[] {
  if (!input) return [];
  let obj: any = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!obj || typeof obj !== 'object') return [];

  const byDate = new Map<string, PrizeHistoryEntry>();

  const putEntry = (rawDate: string, rawVal: any) => {
    const dateKey = String(rawDate || '').trim().slice(0, 10);
    if (!PRIZE_DATE_RE.test(dateKey)) return;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) return;
    const v: any = rawVal;
    const faidaTarget = Math.max(0, Number(v.faidaTarget ?? v.faida_target) || 0);
    const faidaPrize = Math.max(0, Number(v.faidaPrize ?? v.faida_prize) || 0);
    const unitTarget = Math.max(0, Number(v.unitTarget ?? v.unit_target) || 0);
    const unitPrize = Math.max(0, Number(v.unitPrize ?? v.unit_prize) || 0);
    const rawUpdated = v.updatedAt ?? v.updated_at;
    const entry: PrizeHistoryEntry = {
      effectiveDate: dateKey,
      faidaTarget: Number(faidaTarget.toFixed(2)),
      faidaPrize: Number(faidaPrize.toFixed(2)),
      unitTarget: Number(unitTarget.toFixed(2)),
      unitPrize: Number(unitPrize.toFixed(2)),
      ...(typeof rawUpdated === 'string' && rawUpdated.trim()
        ? { updatedAt: rawUpdated.trim() }
        : {}),
    };
    const existing = byDate.get(dateKey);
    if (!existing || !existing.updatedAt || !entry.updatedAt || entry.updatedAt >= existing.updatedAt) {
      byDate.set(dateKey, entry);
    }
  };

  if (Array.isArray(obj)) {
    let count = 0;
    for (const item of obj) {
      if (count >= 1000) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      putEntry(String(item.effectiveDate ?? item.effective_date ?? item.date ?? ''), item);
      count += 1;
    }
  } else {
    let count = 0;
    for (const [k, rawVal] of Object.entries(obj)) {
      if (count >= 1000) break;
      putEntry(k, rawVal);
      count += 1;
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.effectiveDate.localeCompare(b.effectiveDate)
  );
}

function mergePrizeHistoryEntries(
  base: PrizeHistoryEntry[],
  incoming: PrizeHistoryEntry[]
): PrizeHistoryEntry[] {
  const byDate = new Map<string, PrizeHistoryEntry>();
  for (const e of base) byDate.set(e.effectiveDate, e);
  for (const e of incoming) byDate.set(e.effectiveDate, e);
  return Array.from(byDate.values()).sort((a, b) =>
    a.effectiveDate.localeCompare(b.effectiveDate)
  );
}

function sanitizeCustomerDetailsByShop(input: unknown): Record<string, boolean> {
  const clean: Record<string, boolean> = {};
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
  for (const [k, v] of Object.entries(obj)) {
    if (count >= 200) break;
    const key = String(k || '').trim();
    if (!key || key.length > 128) continue;
    if (typeof v === 'boolean') {
      clean[key] = v;
      count += 1;
    } else if (v === 1 || v === 0) {
      clean[key] = v === 1;
      count += 1;
    }
  }
  return clean;
}

function validateRequestHeaders(request: Request): Response | null {
  const deviceId = (request.headers.get('X-Device-ID') || '').trim();
  if (!deviceId || deviceId.length < 4 || deviceId.length > 128) {
    return jsonResponse({ success: false, error: 'Missing or invalid device header' }, 401);
  }
  const authHeader = request.headers.get('Authorization');
  if (authHeader !== null) {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!authHeader.startsWith('Bearer ') || token.length < 10) {
      return jsonResponse({ success: false, error: 'Invalid authorization token' }, 401);
    }
  }
  return null;
}

export async function onRequestOptions() {
  return new Response(null, { headers: CORS_HEADERS });
}

export async function onRequestGet(context: any) {
  const { request, env } = context;
  const authError = validateRequestHeaders(request);
  if (authError) return authError;

  try {
    await ensureSettingsFeatureColumns(env.DB);
    const row = await env.DB.prepare("SELECT * FROM settings WHERE id = 'global'").first();
    return jsonResponse({ success: true, settings: row || null });
  } catch (error: any) {
    return jsonResponse(
      { success: false, error: error?.message || 'Failed to load settings' },
      500
    );
  }
}

export async function onRequestPut(context: any) {
  const { request, env } = context;
  const authError = validateRequestHeaders(request);
  if (authError) return authError;

  try {
    const settings = await request.json().catch(() => null);
    if (!settings || typeof settings !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid settings payload' }, 400);
    }

    const {
      hasAssistant,
      hasCustomerDetails,
      hasCustomerDetailsByShop,
      hasAssistantFaidaTarget,
      hasAssistantFaidaPrize,
      hasAssistantUnitTarget,
      hasAssistantUnitPrize,
      hasAssistantPrizeHistory,
      hasAssistantPrizeUpdatedAt,
    } = await ensureSettingsFeatureColumns(env.DB);
    let existingRow = await env.DB.prepare("SELECT * FROM settings WHERE id = 'global'").first();
    const now = new Date().toISOString();

    if (!existingRow) {
      await env.DB.prepare(
        `
        INSERT OR IGNORE INTO settings (
          id, business_name, currency_symbol, currency_code,
          tax_rate_percent, enable_tax, receipt_paper_width,
          low_stock_threshold_default, updated_at
        ) VALUES ('global', ?, ?, ?, 0, 0, '80mm', 5, ?)
      `
      )
        .bind(
          String(settings.businessName || 'Diocres Hardware&Retail Solutions'),
          String(settings.currencySymbol || 'TSh'),
          String(settings.currencyCode || 'TZS'),
          now
        )
        .run()
        .catch(() => {});
      existingRow = await env.DB.prepare("SELECT * FROM settings WHERE id = 'global'").first();
    }

    const setClauses = [
      'business_name = ?',
      'tagline = ?',
      'address = ?',
      'phone = ?',
      'email = ?',
      'currency_symbol = ?',
      'currency_code = ?',
      'tax_rate_percent = ?',
      'enable_tax = ?',
      'receipt_header_note = ?',
      'receipt_footer_note = ?',
      'receipt_paper_width = ?',
      'low_stock_threshold_default = ?',
      'updated_at = ?',
    ];
    const params: any[] = [
      String(settings.businessName || existingRow?.business_name || 'Diocres Hardware&Retail Solutions'),
      settings.tagline !== undefined ? settings.tagline || null : existingRow?.tagline || null,
      settings.address !== undefined ? settings.address || null : existingRow?.address || null,
      settings.phone !== undefined ? settings.phone || null : existingRow?.phone || null,
      settings.email !== undefined ? settings.email || null : existingRow?.email || null,
      String(settings.currencySymbol || existingRow?.currency_symbol || 'TSh'),
      String(settings.currencyCode || existingRow?.currency_code || 'TZS'),
      settings.taxRatePercent !== undefined
        ? Number(settings.taxRatePercent) || 0
        : Number(existingRow?.tax_rate_percent) || 0,
      settings.enableTax !== undefined
        ? settings.enableTax
          ? 1
          : 0
        : existingRow?.enable_tax
          ? 1
          : 0,
      settings.receiptHeaderNote !== undefined
        ? settings.receiptHeaderNote || null
        : existingRow?.receipt_header_note || null,
      settings.receiptFooterNote !== undefined
        ? settings.receiptFooterNote || null
        : existingRow?.receipt_footer_note || null,
      String(settings.receiptPaperWidth || existingRow?.receipt_paper_width || '80mm'),
      settings.lowStockThresholdDefault !== undefined
        ? Number(settings.lowStockThresholdDefault) || 5
        : Number(existingRow?.low_stock_threshold_default) || 5,
      now,
    ];

    if (hasAssistant) {
      setClauses.push('enable_sales_assistant = ?');
      params.push(
        settings.enableSalesAssistant !== undefined
          ? settings.enableSalesAssistant
            ? 1
            : 0
          : existingRow?.enable_sales_assistant
            ? 1
            : 0
      );
    }
    if (hasCustomerDetails) {
      setClauses.push('enable_customer_details = ?');
      params.push(
        settings.enableCustomerDetails !== undefined
          ? settings.enableCustomerDetails
            ? 1
            : 0
          : existingRow?.enable_customer_details
            ? 1
            : 0
      );
    }
    if (hasCustomerDetailsByShop) {
      const existingMap = sanitizeCustomerDetailsByShop(existingRow?.customer_details_by_shop);
      const hasPatch = settings.customerDetailsByShopPatch !== undefined;
      const hasFullMap = settings.customerDetailsByShop !== undefined;
      const mergedMap = hasPatch
        ? { ...existingMap, ...sanitizeCustomerDetailsByShop(settings.customerDetailsByShopPatch) }
        : hasFullMap
          ? { ...existingMap, ...sanitizeCustomerDetailsByShop(settings.customerDetailsByShop) }
          : existingMap;
      setClauses.push('customer_details_by_shop = ?');
      params.push(JSON.stringify(mergedMap));
    }
    if (hasAssistantFaidaTarget) {
      const raw =
        settings.assistantFaidaTarget !== undefined
          ? settings.assistantFaidaTarget
          : settings.assistant_faida_target;
      const val =
        raw !== undefined
          ? Math.max(0, Number(raw) || 0)
          : Math.max(0, Number(existingRow?.assistant_faida_target) || 0);
      setClauses.push('assistant_faida_target = ?');
      params.push(val);
    }
    if (hasAssistantFaidaPrize) {
      const raw =
        settings.assistantFaidaPrize !== undefined
          ? settings.assistantFaidaPrize
          : settings.assistant_faida_prize;
      const val =
        raw !== undefined
          ? Math.max(0, Number(raw) || 0)
          : Math.max(0, Number(existingRow?.assistant_faida_prize) || 0);
      setClauses.push('assistant_faida_prize = ?');
      params.push(val);
    }
    if (hasAssistantUnitTarget) {
      const raw =
        settings.assistantUnitTarget !== undefined
          ? settings.assistantUnitTarget
          : settings.assistant_unit_target;
      const val =
        raw !== undefined
          ? Math.max(0, Number(raw) || 0)
          : Math.max(0, Number(existingRow?.assistant_unit_target) || 0);
      setClauses.push('assistant_unit_target = ?');
      params.push(val);
    }
    if (hasAssistantUnitPrize) {
      const raw =
        settings.assistantUnitPrize !== undefined
          ? settings.assistantUnitPrize
          : settings.assistant_unit_prize;
      const val =
        raw !== undefined
          ? Math.max(0, Number(raw) || 0)
          : Math.max(0, Number(existingRow?.assistant_unit_prize) || 0);
      setClauses.push('assistant_unit_prize = ?');
      params.push(val);
    }
    let prizeUpdated = false;
    if (hasAssistantPrizeHistory) {
      const existingHistory = sanitizeAssistantPrizeHistory(
        existingRow?.assistant_prize_history
      );
      const hasHistoryPatch = settings.assistantPrizeHistoryPatch !== undefined;
      const hasFullHistory =
        settings.assistantPrizeHistory !== undefined ||
        settings.assistant_prize_history !== undefined;
      let mergedHistory = [...existingHistory];

      if (hasHistoryPatch) {
        const patchEntries = sanitizeAssistantPrizeHistory(settings.assistantPrizeHistoryPatch);
        mergedHistory = mergePrizeHistoryEntries(mergedHistory, patchEntries);
        prizeUpdated = true;
      } else if (hasFullHistory) {
        const incoming = sanitizeAssistantPrizeHistory(
          settings.assistantPrizeHistory !== undefined
            ? settings.assistantPrizeHistory
            : settings.assistant_prize_history
        );
        mergedHistory = mergePrizeHistoryEntries(mergedHistory, incoming);
        prizeUpdated = true;
      } else {
        const nextFT =
          settings.assistantFaidaTarget !== undefined || settings.assistant_faida_target !== undefined
            ? Math.max(0, Number(settings.assistantFaidaTarget ?? settings.assistant_faida_target) || 0)
            : Math.max(0, Number(existingRow?.assistant_faida_target) || 0);
        const nextFP =
          settings.assistantFaidaPrize !== undefined || settings.assistant_faida_prize !== undefined
            ? Math.max(0, Number(settings.assistantFaidaPrize ?? settings.assistant_faida_prize) || 0)
            : Math.max(0, Number(existingRow?.assistant_faida_prize) || 0);
        const nextUT =
          settings.assistantUnitTarget !== undefined || settings.assistant_unit_target !== undefined
            ? Math.max(0, Number(settings.assistantUnitTarget ?? settings.assistant_unit_target) || 0)
            : Math.max(0, Number(existingRow?.assistant_unit_target) || 0);
        const nextUP =
          settings.assistantUnitPrize !== undefined || settings.assistant_unit_prize !== undefined
            ? Math.max(0, Number(settings.assistantUnitPrize ?? settings.assistant_unit_prize) || 0)
            : Math.max(0, Number(existingRow?.assistant_unit_prize) || 0);

        const prevFT = Math.max(0, Number(existingRow?.assistant_faida_target) || 0);
        const prevFP = Math.max(0, Number(existingRow?.assistant_faida_prize) || 0);
        const prevUT = Math.max(0, Number(existingRow?.assistant_unit_target) || 0);
        const prevUP = Math.max(0, Number(existingRow?.assistant_unit_prize) || 0);

        if (nextFT !== prevFT || nextFP !== prevFP || nextUT !== prevUT || nextUP !== prevUP) {
          const todayKey = now.slice(0, 10);
          mergedHistory = mergePrizeHistoryEntries(mergedHistory, [
            {
              effectiveDate: todayKey,
              faidaTarget: Number(nextFT.toFixed(2)),
              faidaPrize: Number(nextFP.toFixed(2)),
              unitTarget: Number(nextUT.toFixed(2)),
              unitPrize: Number(nextUP.toFixed(2)),
              updatedAt: now,
            },
          ]);
          prizeUpdated = true;
        }
      }

      setClauses.push('assistant_prize_history = ?');
      params.push(JSON.stringify(mergedHistory));
    }

    if (hasAssistantPrizeUpdatedAt) {
      const incomingUpdatedAt =
        settings.assistantPrizeUpdatedAt ?? settings.assistant_prize_updated_at;
      const nextUpdatedAt =
        typeof incomingUpdatedAt === 'string' && incomingUpdatedAt.trim()
          ? incomingUpdatedAt.trim()
          : prizeUpdated
            ? now
            : existingRow?.assistant_prize_updated_at || null;
      setClauses.push('assistant_prize_updated_at = ?');
      params.push(nextUpdatedAt);
    }

    await env.DB.prepare(`UPDATE settings SET ${setClauses.join(', ')} WHERE id = 'global'`)
      .bind(...params)
      .run();

    const updated = await env.DB.prepare("SELECT * FROM settings WHERE id = 'global'").first();
    return jsonResponse({ success: true, settings: updated });
  } catch (error: any) {
    return jsonResponse(
      { success: false, error: error?.message || 'Failed to update settings' },
      500
    );
  }
}
