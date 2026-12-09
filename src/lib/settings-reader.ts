import { Pool } from "pg"
import { decryptSecret } from "./crypto"
import { SettingNamespace } from "./types"

const CACHE_TTL_MS = 10_000

const cache = new Map<
  string,
  { data: Record<string, unknown> | null; expiresAt: number }
>()

let primaryPool: Pool | null = null
let secondaryPool: Pool | null = null
let secondaryPoolUrl: string | null = null

function createPool(connectionString: string): Pool {
  const pool = new Pool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 15000,
  })

  pool.on("error", (error) => {
    console.warn(
      "[iran-commerce] Unexpected PostgreSQL pool error:",
      error.message
    )
  })

  return pool
}

function getPool(databaseUrl?: string): Pool {
  const envUrl = process.env.DATABASE_URL

  if (!databaseUrl || databaseUrl === envUrl) {
    if (!primaryPool) {
      const url =
        databaseUrl ||
        envUrl ||
        "postgresql://postgres:postgres@localhost:5432/medusa"
      primaryPool = createPool(url)
    }
    return primaryPool
  }

  if (!secondaryPool || secondaryPoolUrl !== databaseUrl) {
    if (secondaryPool) {
      void secondaryPool.end().catch(() => {})
    }
    secondaryPoolUrl = databaseUrl
    secondaryPool = createPool(databaseUrl)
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
    secondaryPoolUrl = null
  }
}

export async function readNamespaceSetting<T>(
  namespace: SettingNamespace,
  defaults: T,
  databaseUrl?: string
): Promise<T> {
  const cached = cache.get(namespace)
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.data === null) {
      return { ...defaults }
    }
    return { ...defaults, ...cached.data } as T
  }

  const dbUrl = databaseUrl || process.env.DATABASE_URL
  if (!dbUrl) {
    return { ...defaults }
  }

  let pool: Pool
  try {
    pool = getPool(dbUrl)
  } catch (error) {
    console.warn(
      "[iran-commerce] Failed to create database pool, returning defaults:",
      error
    )
    return { ...defaults }
  }

  let cachedData: Record<string, unknown> | null = null
  try {
    const result = await pool.query<{ config: Record<string, unknown> | null }>(
      "SELECT config FROM iran_commerce_setting WHERE namespace = $1 AND deleted_at IS NULL LIMIT 1",
      [namespace]
    )
    if (result.rows.length > 0) {
      cachedData = result.rows[0]?.config ?? null
    }
  } catch (error: unknown) {
    const pgError = error as { code?: string; message?: string }
    if (pgError.code === "42P01" || pgError.message?.includes("connection")) {
      console.warn(
        "[iran-commerce] Table not migrated or connection error, returning defaults:",
        pgError.message
      )
    } else {
      console.warn(
        "[iran-commerce] Error reading namespace setting, returning defaults:",
        pgError.message
      )
    }
    return { ...defaults }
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

interface RawGatewaySetting {
  enabled?: boolean
  merchant_id?: string
  sandbox?: boolean
}

interface RawGeneralSetting {
  store_name?: string
  backend_url?: string
  frontend_callback_url?: string
}

function safeDecrypt(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    return ""
  }
  try {
    return decryptSecret(value.trim())
  } catch (error) {
    console.error(
      "[iran-commerce] Failed to decrypt stored merchant_id. Verify IRAN_COMMERCE_SECRET / JWT_SECRET:",
      error instanceof Error ? error.message : String(error)
    )
    return ""
  }
}

export function resolveFallbackFrontendCallbackUrl(): string {
  const envFrontendUrl = process.env.FRONTEND_URL?.trim()
  return envFrontendUrl
    ? `${envFrontendUrl.replace(/\/$/, "")}/checkout`
    : "http://localhost:3000/checkout"
}

export async function resolvePaymentGeneralConfig(options?: {
  databaseUrl?: string
  backendUrl?: string
  frontendCallbackUrl?: string
}) {
  const dbGeneral = await readNamespaceSetting<RawGeneralSetting>(
    "payment.general",
    {},
    options?.databaseUrl
  )

  const backend_url =
    dbGeneral.backend_url?.trim() ||
    options?.backendUrl?.trim() ||
    process.env.MEDUSA_BACKEND_URL?.trim() ||
    process.env.BACKEND_URL?.trim() ||
    "http://localhost:9000"

  const frontend_callback_url =
    dbGeneral.frontend_callback_url?.trim() ||
    options?.frontendCallbackUrl?.trim() ||
    resolveFallbackFrontendCallbackUrl()

  const store_name = dbGeneral.store_name?.trim() || "Store"

  return {
    store_name,
    backend_url: backend_url.replace(/\/$/, ""),
    frontend_callback_url: frontend_callback_url.replace(/\/$/, ""),
  }
}

export async function resolveZarinpalConfig(options?: {
  merchant_id?: string
  sandbox?: boolean
  databaseUrl?: string
  backendUrl?: string
  frontendCallbackUrl?: string
}) {
  const [dbGateway, general] = await Promise.all([
    readNamespaceSetting<RawGatewaySetting>(
      "payment.zarinpal",
      {},
      options?.databaseUrl
    ),
    resolvePaymentGeneralConfig(options),
  ])

  const fallbackMerchantId = (
    options?.merchant_id ||
    process.env.ZARINPAL_MERCHANT_ID ||
    ""
  ).trim()

  const decryptedDbMerchantId = safeDecrypt(dbGateway.merchant_id)
  const merchant_id = decryptedDbMerchantId || fallbackMerchantId

  const enabled =
    typeof dbGateway.enabled === "boolean"
      ? dbGateway.enabled
      : Boolean(fallbackMerchantId)

  const sandbox =
    typeof dbGateway.sandbox === "boolean"
      ? dbGateway.sandbox
      : options?.sandbox ?? false

  return {
    enabled,
    merchant_id,
    sandbox,
    ...general,
  }
}

export async function resolveZibalConfig(options?: {
  merchant_id?: string
  sandbox?: boolean
  databaseUrl?: string
  backendUrl?: string
  frontendCallbackUrl?: string
}) {
  const [dbGateway, general] = await Promise.all([
    readNamespaceSetting<RawGatewaySetting>(
      "payment.zibal",
      {},
      options?.databaseUrl
    ),
    resolvePaymentGeneralConfig(options),
  ])

  const fallbackMerchantId = (
    options?.merchant_id ||
    process.env.ZIBAL_MERCHANT_ID ||
    ""
  ).trim()

  const decryptedDbMerchantId = safeDecrypt(dbGateway.merchant_id)
  const merchant_id = decryptedDbMerchantId || fallbackMerchantId

  const enabled =
    typeof dbGateway.enabled === "boolean"
      ? dbGateway.enabled
      : Boolean(fallbackMerchantId)

  const sandbox =
    typeof dbGateway.sandbox === "boolean"
      ? dbGateway.sandbox
      : options?.sandbox ?? false

  return {
    enabled,
    merchant_id,
    sandbox,
    ...general,
  }
}