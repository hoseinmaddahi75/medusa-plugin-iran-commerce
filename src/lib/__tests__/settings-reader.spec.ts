const queryMock = jest.fn()
const onMock = jest.fn()
const endMock = jest.fn().mockResolvedValue(undefined)

jest.mock("pg", () => ({
  Pool: jest.fn().mockImplementation(() => ({
    query: queryMock,
    on: onMock,
    end: endMock,
  })),
}))

import { encryptSecret } from "../crypto"
import {
  closeSettingsPool,
  invalidateSettingsCache,
  resolveZarinpalConfig,
  resolveZibalConfig,
} from "../settings-reader"

describe("settings-reader", () => {
  const originalEnv = { ...process.env }

  beforeEach(async () => {
    jest.clearAllMocks()
    invalidateSettingsCache()
    await closeSettingsPool()
    process.env = {
      ...originalEnv,
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/test",
    }
    delete process.env.MEDUSA_BACKEND_URL
    delete process.env.BACKEND_URL
    delete process.env.FRONTEND_URL
    delete process.env.ZARINPAL_MERCHANT_ID
    delete process.env.ZIBAL_MERCHANT_ID
  })

  afterAll(async () => {
    await closeSettingsPool()
    process.env = originalEnv
  })

  it("registers an error listener on the pg Pool and decrypts merchant_id with general settings", async () => {
    const encryptedMerchant = encryptSecret("11111111-2222-3333-4444-555555555555")

    queryMock.mockImplementation(async (_sql: string, params: string[]) => {
      if (params[0] === "payment.zarinpal") {
        return {
          rows: [
            {
              config: {
                enabled: true,
                sandbox: false,
                merchant_id: encryptedMerchant,
              },
            },
          ],
        }
      }
      if (params[0] === "payment.general") {
        return {
          rows: [
            {
              config: {
                store_name: "My Shop",
                backend_url: "https://api.myshop.ir/",
                frontend_callback_url: "https://myshop.ir/checkout/",
              },
            },
          ],
        }
      }
      return { rows: [] }
    })

    const config = await resolveZarinpalConfig()

    expect(onMock).toHaveBeenCalledWith("error", expect.any(Function))
    expect(config).toEqual({
      enabled: true,
      sandbox: false,
      merchant_id: "11111111-2222-3333-4444-555555555555",
      store_name: "My Shop",
      backend_url: "https://api.myshop.ir",
      frontend_callback_url: "https://myshop.ir/checkout",
    })

    const cachedConfig = await resolveZarinpalConfig()
    expect(cachedConfig).toEqual(config)
    expect(queryMock).toHaveBeenCalledTimes(2)

    invalidateSettingsCache()
    await resolveZarinpalConfig()
    expect(queryMock).toHaveBeenCalledTimes(4)
  })

  it("falls back to environment variables when DB records are empty", async () => {
    process.env.MEDUSA_BACKEND_URL = "https://env-api.shop.ir/"
    process.env.FRONTEND_URL = "https://env.shop.ir/"
    process.env.ZIBAL_MERCHANT_ID = "env-zibal-token"

    queryMock.mockResolvedValue({ rows: [] })

    const config = await resolveZibalConfig()

    expect(config).toEqual({
      enabled: true,
      sandbox: false,
      merchant_id: "env-zibal-token",
      store_name: "Store",
      backend_url: "https://env-api.shop.ir",
      frontend_callback_url: "https://env.shop.ir/checkout",
    })
  })

  it("returns defaults gracefully when the settings table is not migrated yet", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {})
    queryMock.mockRejectedValue({ code: "42P01", message: "relation does not exist" })

    const config = await resolveZarinpalConfig({
      merchant_id: "opt-merchant",
      sandbox: true,
    })

    expect(config.enabled).toBe(true)
    expect(config.sandbox).toBe(true)
    expect(config.merchant_id).toBe("opt-merchant")
    warnSpy.mockRestore()
  })
})