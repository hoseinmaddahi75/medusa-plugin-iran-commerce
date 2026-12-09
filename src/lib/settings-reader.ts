import { Pool } from "pg"
import { SettingNamespace } from "./types"

const CACHE_TTL_MS = 10_000

const cache = new Map<string, { data: Record<string, unknown> | null; expiresAt: number }>()

let primaryPool: Pool | null = null
let secondaryPool: Pool | null = null

function getPool(databaseUrl?: string): Pool {
  if (!databaseUrl) {
    if (!primaryPool) {
      const url = process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/medusa"
      primaryPool = new Pool({ connectionString: url, max: 2, idleTimeoutMillis: 15000 })
    }
    return primaryPool
  }

  if (!secondaryPool || !((secondaryPool as any).config) || (secondaryPool as any).config.connectionString !== databaseUrl) {
    secondaryPool = new Pool({ connectionString: databaseUrl, max: 2, idleTimeoutMillis: 15000 })
  }
  return secondaryPool
}

export function invalidateSettingsCache(namespace?: string): void {
  if (namespace) {
    cache.delete(namespace)
  } else {
    cache.clear()
  }
}

export async function closeSettingsPool(): Promise<void> {
  if (primaryPool) {
    await primaryPool.end()
    primaryPool = null
  }
  if (secondaryPool) {
    await secondaryPool.end()
    secondaryPool = null
  }
}

export async function readNamespaceSetting<T>(
  namespace: SettingNamespace,
  defaults: T,
  databaseUrl?: string
): Promise<T> {
  // Check cache first
  const cached = cache.get(namespace)
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.data === null) {
      return { ...defaults }
    }
    return { ...defaults, ...cached.data } as T
  }

  // Resolve database URL
  const dbUrl = databaseUrl || process.env.DATABASE_URL
  if (!dbUrl) {
    return { ...defaults }
  }

  let pool: Pool
  try {
    pool = getPool(dbUrl)
  } catch (error) {
    console.warn("Failed to create database pool for settings read, returning defaults", error)
    return { ...defaults }
  }

  // Query the setting
  let result: any
  try {
    result = await pool.query(
      "SELECT config FROM iran_commerce_setting WHERE namespace = $1 AND deleted_at IS NULL LIMIT 1",
      [namespace]
    )
  } catch (error: any) {
    // Table not migrated yet (42P01) or connection error
    if (error.code === "42P01" || error.message?.includes("connection")) {
      console.warn("Table not migrated or connection error, returning defaults", error.message)
    } else {
      console.warn("Error reading namespace setting, returning defaults", error.message)
    }
    return { ...defaults }
  }

  // Store in cache
  let cachedData: Record<string, unknown> | null = null
  if (result && result.rows && result.rows.length > 0) {
    cachedData = result.rows[0]?.config
  }
  cache.set(namespace, {
    data: cachedData,
    expiresAt: Date.now() + CACHE_TTL_MS,
  })

  if (cachedData === null) {
    return { ...defaults }
  }

  return { ...defaults, ...cachedData } as T
}

/**
 * resolveZarinpalConfig - resolves Zarinpal config with DB fallback and env/options fallback
 */
export function resolveZarinpalConfig(
  options?: {
    merchant_id?: string;
    sandbox?: boolean;
    databaseUrl?: string;
    backendUrl?: string;
    frontendCallbackUrl?: string;
  }
) {
  return readNamespaceSetting(
    "payment.zarinpal",
    {
      enabled: false,
      merchant_id: "",
      sandbox: false,
      store_name: "فروشگاه",
      backend_url: "http://localhost:9000",
      frontend_callback_url: "http://localhost:3000/checkout",
    },
    options?.databaseUrl
  ).then((merged) => {
    const enabled =
      merged.enabled !== undefined
        ? merged.enabled
        : (options?.merchant_id || process.env.ZARINPAL_MERCHANT_ID || "")
          ? true
          : false

    const merchant_id =
      merged.merchant_id ||
      (options?.merchant_id || process.env.ZARINPAL_MERCHANT_ID || "")

    const sandbox =
      merged.sandbox !== undefined
        ? merged.sandbox
        : options?.sandbox ?? false

    const backend_url =
      merged.backend_url || options?.backendUrl || process.env.MEDUSA_BACKEND_URL || process.env.BACKEND_URL || "http://localhost:9000"

    const frontend_callback_url =
      merged.frontend_callback_url ||
      options?.frontendCallbackUrl ||
      (process.env.FRONTEND_URL
        ? process.env.FRONTEND_URL.replace(/\/$/, "") + "/checkout"
        : "http://localhost:3000/checkout")

    const store_name = merged.store_name || "فروشگاه"

    return {
      enabled,
      merchant_id: merchant_id ? String(merchant_id) : "",
      sandbox,
      store_name,
      backend_url: backend_url.replace(/\/$/, ""),
      frontend_callback_url: frontend_callback_url.replace(/\/$/, ""),
    }
  })
}

/**
 * resolveZibalConfig - resolves Zibal config with DB fallback and env/options fallback
 */
export function resolveZibalConfig(
  options?: {
    merchant_id?: string;
    sandbox?: boolean;
    databaseUrl?: string;
    backendUrl?: string;
    frontendCallbackUrl?: string;
  }
) {
  return readNamespaceSetting(
    "payment.zibal",
    {
      enabled: false,
      merchant_id: "",
      sandbox: false,
      store_name: "فروشگاه",
      backend_url: "http://localhost:9000",
      frontend_callback_url: "http://localhost:3000/checkout",
    },
    options?.databaseUrl
  ).then((merged) => {
    const enabled =
      merged.enabled !== undefined
        ? merged.enabled
        : (options?.merchant_id || process.env.ZIBAL_MERCHANT_ID || "")
          ? true
          : false

    const merchant_id =
      merged.merchant_id ||
      (options?.merchant_id || process.env.ZIBAL_MERCHANT_ID || "")

    const sandbox =
      merged.sandbox !== undefined
        ? merged.sandbox
        : options?.sandbox ?? false

    const backend_url =
      merged.backend_url || options?.backendUrl || process.env.MEDUSA_BACKEND_URL || process.env.BACKEND_URL || "http://localhost:9000"

    const frontend_callback_url =
      merged.frontend_callback_url ||
      options?.frontendCallbackUrl ||
      (process.env.FRONTEND_URL
        ? process.env.FRONTEND_URL.replace(/\/$/, "") + "/checkout"
        : "http://localhost:3000/checkout")

    const store_name = merged.store_name || "فروشگاه"

    return {
      enabled,
      merchant_id: merchant_id ? String(merchant_id) : "",
      sandbox,
      store_name,
      backend_url: backend_url.replace(/\/$/, ""),
      frontend_callback_url: frontend_callback_url.replace(/\/$/, ""),
    }
  })
}

/**
 * resolvePaymentGeneralConfig - resolves payment.general config with DB fallback and env/options fallback
 */
export function resolvePaymentGeneralConfig(
  options?: {
    databaseUrl?: string;
    backendUrl?: string;
    frontendCallbackUrl?: string;
  }
) {
  return readNamespaceSetting(
    "payment.general",
    {
      store_name: "فروشگاه",
      backend_url: "http://localhost:9000",
      frontend_callback_url: "http://localhost:3000/checkout",
    },
    options?.databaseUrl
  ).then((merged) => {
    const backend_url =
      merged.backend_url ||
      options?.backendUrl ||
      process.env.MEDUSA_BACKEND_URL ||
      process.env.BACKEND_URL ||
      "http://localhost:9000"

    const frontend_callback_url =
      merged.frontend_callback_url ||
      options?.frontendCallbackUrl ||
      (process.env.FRONTEND_URL
        ? process.env.FRONTEND_URL.replace(/\/$/, "") + "/checkout"
        : "http://localhost:3000/checkout")

    const store_name = merged.store_name || "فروشگاه"

    return {
      store_name,
      backend_url: backend_url.replace(/\/$/, ""),
      frontend_callback_url: frontend_callback_url.replace(/\/$/, ""),
    }
  })
}