import { PaymentSessionStatus } from "@medusajs/framework/utils"
import { resolveZibalConfig } from "../../../lib/settings-reader"
import ZibalPaymentProvider from "../service"

jest.mock("../../../lib/settings-reader", () => ({
  resolveZibalConfig: jest.fn(),
}))

const resolveConfigMock = resolveZibalConfig as jest.MockedFunction<
  typeof resolveZibalConfig
>

const fetchMock = jest.spyOn(global, "fetch")

const baseConfig = {
  enabled: true,
  merchant_id: "",
  sandbox: true,
  store_name: "فروشگاه تست",
  backend_url: "https://backend.example.com",
  frontend_callback_url: "https://frontend.example.com/checkout",
}

function mockJsonResponse(payload: unknown): void {
  fetchMock.mockResolvedValueOnce({
    status: 200,
    json: async () => payload,
  } as unknown as Response)
}

function lastRequestBody(): Record<string, unknown> {
  const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
  return JSON.parse(String(call[1]?.body)) as Record<string, unknown>
}

describe("ZibalPaymentProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    resolveConfigMock.mockResolvedValue({ ...baseConfig })
  })

  afterAll(() => {
    fetchMock.mockRestore()
  })

  describe("initiatePayment", () => {
    it("uses merchant 'zibal' and the sandbox flow when sandbox is enabled", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        merchant_id: "ignored-in-sandbox",
        sandbox: true,
      })
      mockJsonResponse({ result: 100, trackId: 123456789 })

      const provider = new ZibalPaymentProvider({}, { sandbox: true })
      const result = await provider.initiatePayment({
        amount: 50000,
        currency_code: "irr",
      })

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://gateway.zibal.ir/v1/request"
      )

      const body = lastRequestBody()
      expect(body.merchant).toBe("zibal")
      expect(body.amount).toBe(50000)
      expect(body.callbackUrl).toBe(
        "https://backend.example.com/iran-commerce/payment/zibal/callback"
      )
      expect(body.description).toBe("پرداخت سفارش - فروشگاه تست")

      expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
        "Content-Type": "application/json",
        Accept: "application/json",
      })

      expect(result.id).toBe("123456789")
      expect(result.data).toEqual({
        gateway: "zibal",
        trackId: 123456789,
        trackIdStr: "123456789",
        payment_url: "https://gateway.zibal.ir/start/123456789",
        gateway_amount: 50000,
        currency: "IRR",
        sandbox: true,
      })
    })

    it("sends the exact Rial amount and configured merchant in production", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        merchant_id: "prod-zibal-merchant",
        sandbox: false,
      })
      mockJsonResponse({ result: 100, trackId: 555000111 })

      const provider = new ZibalPaymentProvider(
        {},
        { merchant_id: "prod-zibal-merchant", sandbox: false }
      )
      const result = await provider.initiatePayment({
        amount: 25000,
        currency_code: "irr",
      })

      const body = lastRequestBody()
      expect(body.merchant).toBe("prod-zibal-merchant")
      expect(body.amount).toBe(25000)
      expect(body.callbackUrl).toBe(
        "https://backend.example.com/iran-commerce/payment/zibal/callback"
      )

      expect(result.data).toMatchObject({
        gateway_amount: 25000,
        currency: "IRR",
        sandbox: false,
      })
    })

    it("converts IRT amounts to Rials in production", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        merchant_id: "prod-zibal-merchant",
        sandbox: false,
      })
      mockJsonResponse({ result: 100, trackId: 555000112 })

      const provider = new ZibalPaymentProvider({}, { sandbox: false })
      await provider.initiatePayment({
        amount: 5000,
        currency_code: "irt",
      })

      expect(lastRequestBody().amount).toBe(50000)
    })

    it("throws when the gateway is disabled", async () => {
      resolveConfigMock.mockResolvedValue({ ...baseConfig, enabled: false })
      const provider = new ZibalPaymentProvider({}, {})

      await expect(
        provider.initiatePayment({ amount: 50000, currency_code: "irr" })
      ).rejects.toThrow("Zibal payment gateway is disabled.")
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("throws when production merchant token is missing", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        sandbox: false,
        merchant_id: "",
      })
      const provider = new ZibalPaymentProvider({}, { sandbox: false })

      await expect(
        provider.initiatePayment({ amount: 50000, currency_code: "irr" })
      ).rejects.toThrow("Zibal merchant token is not configured.")
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe("updatePayment", () => {
    it("reuses existing session data when amount has not changed", async () => {
      const provider = new ZibalPaymentProvider({}, { sandbox: true })
      const existingData = {
        gateway: "zibal",
        trackId: 123456,
        trackIdStr: "123456",
        payment_url: "https://gateway.zibal.ir/start/123456",
        gateway_amount: 50000,
        currency: "IRR",
        sandbox: true,
      }

      const result = await provider.updatePayment({
        amount: 50000,
        currency_code: "irr",
        data: existingData,
      })

      expect(fetchMock).not.toHaveBeenCalled()
      expect(result.data).toEqual(existingData)
    })

    it("creates a new gateway transaction when cart amount changes", async () => {
      mockJsonResponse({ result: 100, trackId: 999888 })
      const provider = new ZibalPaymentProvider({}, { sandbox: true })

      const result = await provider.updatePayment({
        amount: 80000,
        currency_code: "irr",
        data: {
          gateway: "zibal",
          trackId: 123456,
          trackIdStr: "123456",
          payment_url: "https://gateway.zibal.ir/start/123456",
          gateway_amount: 50000,
        },
      })

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(lastRequestBody().amount).toBe(80000)
      expect(result.data).toMatchObject({
        trackId: 999888,
        trackIdStr: "999888",
        gateway_amount: 80000,
      })
    })
  })

  describe("authorizePayment", () => {
    it("authorizes with result 100", async () => {
      mockJsonResponse({
        result: 100,
        amount: 50000,
        refNumber: "REF100",
        cardNumber: "627412******1234",
        paidAt: "2026-01-01T10:00:00.000Z",
      })

      const provider = new ZibalPaymentProvider({}, { sandbox: true })
      const result = await provider.authorizePayment({
        data: {
          trackId: 123456789,
          gateway_amount: 50000,
          sandbox: true,
        },
      })

      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://gateway.zibal.ir/v1/verify"
      )
      expect(lastRequestBody()).toEqual({
        merchant: "zibal",
        trackId: 123456789,
      })
      expect(result.status).toBe(PaymentSessionStatus.AUTHORIZED)
      expect(result.data?.refNumber).toBe("REF100")
      expect(result.data?.verified_result).toBe(100)
    })

    it("authorizes with result 201", async () => {
      mockJsonResponse({
        result: 201,
        amount: 50000,
        refNumber: "REF201",
      })

      const provider = new ZibalPaymentProvider({}, { sandbox: true })
      const result = await provider.authorizePayment({
        data: {
          trackId: 987654321,
          gateway_amount: 50000,
          sandbox: true,
        },
      })

      expect(result.status).toBe(PaymentSessionStatus.AUTHORIZED)
      expect(result.data?.refNumber).toBe("REF201")
      expect(result.data?.verified_result).toBe(201)
    })

    it("rejects when the returned amount does not match gateway_amount", async () => {
      mockJsonResponse({
        result: 100,
        amount: 49999,
        refNumber: "REF-MISMATCH",
      })

      const provider = new ZibalPaymentProvider({}, { sandbox: true })
      const result = await provider.authorizePayment({
        data: {
          trackId: 123456789,
          gateway_amount: 50000,
          sandbox: true,
        },
      })

      expect(result.status).toBe(PaymentSessionStatus.ERROR)
      expect(result.data?.verify_error).toBe("amount_mismatch")
      expect(result.data?.returned_amount).toBe(49999)
    })

    it("returns error status when trackId is missing", async () => {
      const provider = new ZibalPaymentProvider({}, { sandbox: true })
      const result = await provider.authorizePayment({
        data: { gateway_amount: 50000 },
      })

      expect(result.status).toBe(PaymentSessionStatus.ERROR)
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe("refundPayment and getPaymentStatus", () => {
    it("throws NOT_ALLOWED on refundPayment", async () => {
      const provider = new ZibalPaymentProvider({}, {})
      await expect(
        provider.refundPayment({ amount: 50000, data: {} })
      ).rejects.toThrow("Automatic refunds are not supported by Zibal")
    })

    it("prioritizes CANCELED, then CAPTURED, then AUTHORIZED, then PENDING", async () => {
      const provider = new ZibalPaymentProvider({}, {})

      expect(
        (
          await provider.getPaymentStatus({
            data: { refNumber: "1", captured_at: "2026-01-01", canceled_at: "2026-01-02" },
          })
        ).status
      ).toBe(PaymentSessionStatus.CANCELED)

      expect(
        (
          await provider.getPaymentStatus({
            data: { refNumber: "1", captured_at: "2026-01-01" },
          })
        ).status
      ).toBe(PaymentSessionStatus.CAPTURED)

      expect(
        (await provider.getPaymentStatus({ data: { refNumber: "1" } })).status
      ).toBe(PaymentSessionStatus.AUTHORIZED)

      expect((await provider.getPaymentStatus({ data: {} })).status).toBe(
        PaymentSessionStatus.PENDING
      )
    })
  })
})