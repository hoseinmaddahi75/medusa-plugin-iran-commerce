import { PaymentSessionStatus } from "@medusajs/framework/utils"
import { resolveZarinpalConfig } from "../../../lib/settings-reader"
import ZarinpalPaymentProvider from "../service"

jest.mock("../../../lib/settings-reader", () => ({
  resolveZarinpalConfig: jest.fn(),
}))

const resolveConfigMock = resolveZarinpalConfig as jest.MockedFunction<
  typeof resolveZarinpalConfig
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

describe("ZarinpalPaymentProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    resolveConfigMock.mockResolvedValue({ ...baseConfig })
  })

  afterAll(() => {
    fetchMock.mockRestore()
  })

  describe("initiatePayment", () => {
    it("uses the sandbox endpoint and default UUID when merchant_id is empty", async () => {
      mockJsonResponse({
        data: {
          code: 100,
          authority: "A000000000000000000000000000000000000",
        },
      })

      const provider = new ZarinpalPaymentProvider({}, { sandbox: true })
      const result = await provider.initiatePayment({
        amount: 50000,
        currency_code: "irr",
      })

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://sandbox.zarinpal.com/pg/v4/payment/request.json"
      )

      const body = lastRequestBody()
      expect(body.merchant_id).toBe(
        "00000000-0000-0000-0000-000000000000"
      )
      expect(body.amount).toBe(50000)
      expect(body.currency).toBe("IRR")
      expect(body.callback_url).toBe(
        "https://backend.example.com/iran-commerce/payment/zarinpal/callback"
      )
      expect(body.description).toBe("پرداخت سفارش - فروشگاه تست")

      expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
        "Content-Type": "application/json",
        Accept: "application/json",
      })

      expect(result.id).toBe("A000000000000000000000000000000000000")
      expect(result.data).toEqual({
        gateway: "zarinpal",
        authority: "A000000000000000000000000000000000000",
        payment_url:
          "https://sandbox.zarinpal.com/pg/StartPay/A000000000000000000000000000000000000",
        gateway_amount: 50000,
        currency: "IRR",
        sandbox: true,
      })
    })

    it("falls back to the sandbox UUID when merchant_id is not 36 characters", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        sandbox: true,
        merchant_id: "short-test-token",
      })
      mockJsonResponse({
        data: {
          code: 100,
          authority: "A000000000000000000000000000000000002",
        },
      })

      const provider = new ZarinpalPaymentProvider(
        {},
        { sandbox: true, merchant_id: "short-test-token" }
      )
      await provider.initiatePayment({
        amount: 50000,
        currency_code: "irr",
      })

      expect(lastRequestBody().merchant_id).toBe(
        "00000000-0000-0000-0000-000000000000"
      )
    })

    it("uses the production endpoint and converts IRT to Rials", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        merchant_id: "prod-merchant-id",
        sandbox: false,
      })
      mockJsonResponse({
        data: {
          code: 100,
          authority: "A000000000000000000000000000000000001",
        },
      })

      const provider = new ZarinpalPaymentProvider(
        {},
        { merchant_id: "prod-merchant-id", sandbox: false }
      )
      const result = await provider.initiatePayment({
        amount: 5000,
        currency_code: "irt",
      })

      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://payment.zarinpal.com/pg/v4/payment/request.json"
      )

      const body = lastRequestBody()
      expect(body.merchant_id).toBe("prod-merchant-id")
      expect(body.amount).toBe(50000)
      expect(body.currency).toBe("IRR")

      expect(result.data).toMatchObject({
        gateway_amount: 50000,
        currency: "IRR",
        sandbox: false,
      })
    })

    it("throws when the gateway is disabled", async () => {
      resolveConfigMock.mockResolvedValue({ ...baseConfig, enabled: false })
      const provider = new ZarinpalPaymentProvider({}, {})

      await expect(
        provider.initiatePayment({ amount: 50000, currency_code: "irr" })
      ).rejects.toThrow("درگاه پرداخت زرین‌پال غیرفعال است.")
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("throws when production merchant_id is missing", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        sandbox: false,
        merchant_id: "",
      })
      const provider = new ZarinpalPaymentProvider({}, { sandbox: false })

      await expect(
        provider.initiatePayment({ amount: 50000, currency_code: "irr" })
      ).rejects.toThrow("مرچنت کد زرین‌پال تنظیم نشده است.")
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("includes customer email and phone metadata when provided", async () => {
      mockJsonResponse({ data: { code: 100, authority: "A1" } })
      const provider = new ZarinpalPaymentProvider({}, { sandbox: true })

      await provider.initiatePayment({
        amount: 50000,
        currency_code: "irr",
        context: {
          customer: {
            id: "cus_1",
            email: "test@example.com",
            phone: "09120000000",
          },
        },
      })

      expect(lastRequestBody().metadata).toEqual({
        email: "test@example.com",
        mobile: "09120000000",
      })
    })

    it("throws with the gateway error code and message on failure", async () => {
      mockJsonResponse({
        data: { code: -9, message: "validation error" },
        errors: { code: -9, message: "merchant not found" },
      })
      const provider = new ZarinpalPaymentProvider({}, { sandbox: true })

      await expect(
        provider.initiatePayment({ amount: 50000, currency_code: "irr" })
      ).rejects.toThrow(/زرین‌پال/)
    })
  })

  describe("authorizePayment", () => {
    it("authorizes with code 100 and returns ref_id", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        sandbox: false,
        merchant_id: "prod-merchant-id",
      })
      mockJsonResponse({
        data: {
          code: 100,
          ref_id: 123456789,
          card_pan: "6037****1234",
          fee: 0,
        },
      })

      const provider = new ZarinpalPaymentProvider({}, { sandbox: false })
      const result = await provider.authorizePayment({
        data: {
          authority: "A0001",
          gateway_amount: 50000,
          sandbox: true,
        },
      })

      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://sandbox.zarinpal.com/pg/v4/payment/verify.json"
      )
      expect(lastRequestBody()).toEqual({
        merchant_id: "00000000-0000-0000-0000-000000000000",
        amount: 50000,
        authority: "A0001",
      })
      expect(result.status).toBe(PaymentSessionStatus.AUTHORIZED)
      expect(result.data?.ref_id).toBe(123456789)
      expect(result.data?.verified_code).toBe(100)
    })

    it("authorizes with code 101", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        sandbox: false,
        merchant_id: "prod-merchant-id",
      })
      mockJsonResponse({ data: { code: 101, ref_id: 987654321 } })

      const provider = new ZarinpalPaymentProvider({}, { sandbox: false })
      const result = await provider.authorizePayment({
        data: { authority: "A0002", gateway_amount: 50000, sandbox: false },
      })

      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://payment.zarinpal.com/pg/v4/payment/verify.json"
      )
      expect(result.status).toBe(PaymentSessionStatus.AUTHORIZED)
      expect(result.data?.ref_id).toBe(987654321)
      expect(result.data?.verified_code).toBe(101)
    })

    it("returns error status on non-100/101 code", async () => {
      resolveConfigMock.mockResolvedValue({
        ...baseConfig,
        sandbox: false,
        merchant_id: "prod-merchant-id",
      })
      mockJsonResponse({ data: { code: -51 }, errors: { message: "failed" } })

      const provider = new ZarinpalPaymentProvider({}, {})
      const result = await provider.authorizePayment({
        data: { authority: "A0003", gateway_amount: 50000, sandbox: false },
      })

      expect(result.status).toBe(PaymentSessionStatus.ERROR)
      expect(result.data?.verify_error).toEqual({ message: "failed" })
    })
  })
})
