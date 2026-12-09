const completeCartRunMock = jest.fn()

jest.mock("@medusajs/medusa/core-flows", () => ({
  completeCartWorkflow: jest.fn(() => ({
    run: completeCartRunMock,
  })),
}))

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { runVerifyAndCompleteIranPayment } from "../verify-iran-payment"

describe("runVerifyAndCompleteIranPayment", () => {
  const queryGraphMock = jest.fn()
  const authorizePaymentSessionMock = jest.fn()
  const capturePaymentMock = jest.fn()
  const lockExecuteMock = jest.fn(
    async (_key: string, fn: () => Promise<unknown>) => fn()
  )
  const loggerErrorMock = jest.fn()

  const container = {
    resolve: jest.fn((key: string) => {
      if (key === ContainerRegistrationKeys.QUERY) {
        return { graph: queryGraphMock }
      }
      if (key === Modules.PAYMENT) {
        return {
          authorizePaymentSession: authorizePaymentSessionMock,
          capturePayment: capturePaymentMock,
        }
      }
      if (key === Modules.LOCKING) {
        return { execute: lockExecuteMock }
      }
      if (key === ContainerRegistrationKeys.LOGGER) {
        return { error: loggerErrorMock }
      }
      throw new Error(`Unknown container key: ${key}`)
    }),
  } as unknown as MedusaContainer

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("returns failed when reference is empty", async () => {
    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zarinpal", reference: "   ", isSuccessParam: true },
      container
    )

    expect(result).toEqual({ status: "failed", reason: "missing_reference" })
    expect(lockExecuteMock).not.toHaveBeenCalled()
  })

  it("returns session_not_found when no matching payment session exists", async () => {
    queryGraphMock.mockResolvedValue({ data: [] })

    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zarinpal", reference: "A_MISSING", isSuccessParam: true },
      container
    )

    expect(lockExecuteMock).toHaveBeenCalledWith(
      "iran-payment:zarinpal:A_MISSING",
      expect.any(Function),
      { timeout: 15 }
    )
    expect(result).toEqual({
      status: "session_not_found",
      reason: "session_not_found",
    })
  })

  it("returns existing order idempotently if cart is already completed", async () => {
    queryGraphMock.mockImplementation(async ({ entity }: { entity: string }) => {
      if (entity === "payment_session") {
        return {
          data: [
            {
              id: "payses_1",
              amount: 50000,
              currency_code: "irr",
              data: { authority: "A_DONE", gateway_amount: 50000 },
              payment_collection: { cart: { id: "cart_1" } },
            },
          ],
        }
      }
      return { data: [{ id: "cart_1", order: { id: "order_existing" } }] }
    })

    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zarinpal", reference: "A_DONE", isSuccessParam: true },
      container
    )

    expect(result).toEqual({
      status: "success",
      order_id: "order_existing",
      already_completed: true,
    })
    expect(authorizePaymentSessionMock).not.toHaveBeenCalled()
  })

  it("returns cancelled when gateway reports cancellation", async () => {
    queryGraphMock.mockImplementation(async ({ entity }: { entity: string }) => {
      if (entity === "payment_session") {
        return {
          data: [
            {
              id: "payses_1",
              amount: 50000,
              currency_code: "irr",
              data: { authority: "A_CANCEL", gateway_amount: 50000 },
              payment_collection: { cart: { id: "cart_1" } },
            },
          ],
        }
      }
      return { data: [{ id: "cart_1", order: null }] }
    })

    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zarinpal", reference: "A_CANCEL", isSuccessParam: false },
      container
    )

    expect(result).toEqual({ status: "cancelled", reason: "user_cancelled" })
    expect(authorizePaymentSessionMock).not.toHaveBeenCalled()
  })

  it("blocks verification with amount_mismatch when session amount differs from gateway_amount", async () => {
    queryGraphMock.mockImplementation(async ({ entity }: { entity: string }) => {
      if (entity === "payment_session") {
        return {
          data: [
            {
              id: "payses_1",
              amount: 7000,
              currency_code: "irt",
              data: { authority: "A_STALE", gateway_amount: 50000 },
              payment_collection: { cart: { id: "cart_1" } },
            },
          ],
        }
      }
      return { data: [{ id: "cart_1", order: null }] }
    })

    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zarinpal", reference: "A_STALE", isSuccessParam: true },
      container
    )

    expect(result).toEqual({ status: "failed", reason: "amount_mismatch" })
    expect(authorizePaymentSessionMock).not.toHaveBeenCalled()
    expect(loggerErrorMock).toHaveBeenCalled()
  })

  it("authorizes, completes cart, and then captures payment on happy path", async () => {
    const callOrder: string[] = []

    queryGraphMock.mockImplementation(async ({ entity }: { entity: string }) => {
      if (entity === "payment_session") {
        return {
          data: [
            {
              id: "payses_1",
              amount: 5000,
              currency_code: "irt",
              data: { trackIdStr: "123456", gateway_amount: 50000 },
              payment_collection: { cart: { id: "cart_1" } },
            },
          ],
        }
      }
      return { data: [{ id: "cart_1", order: null }] }
    })

    authorizePaymentSessionMock.mockImplementation(async () => {
      callOrder.push("authorize")
      return { id: "pay_1", amount: 5000 }
    })
    completeCartRunMock.mockImplementation(async () => {
      callOrder.push("completeCart")
      return { result: { id: "order_1" } }
    })
    capturePaymentMock.mockImplementation(async () => {
      callOrder.push("capture")
      return {}
    })

    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zibal", reference: "123456", isSuccessParam: true },
      container
    )

    expect(result).toEqual({ status: "success", order_id: "order_1" })
    expect(callOrder).toEqual(["authorize", "completeCart", "capture"])
  })

  it("logs CRITICAL error and skips capture when completeCart fails after authorization", async () => {
    queryGraphMock.mockImplementation(async ({ entity }: { entity: string }) => {
      if (entity === "payment_session") {
        return {
          data: [
            {
              id: "payses_1",
              amount: 50000,
              currency_code: "irr",
              data: { authority: "A_OOS", gateway_amount: 50000 },
              payment_collection: { cart: { id: "cart_1" } },
            },
          ],
        }
      }
      return { data: [{ id: "cart_1", order: null }] }
    })

    authorizePaymentSessionMock.mockResolvedValue({ id: "pay_1", amount: 50000 })
    completeCartRunMock.mockRejectedValue(new Error("Insufficient inventory"))

    const result = await runVerifyAndCompleteIranPayment(
      { gateway: "zarinpal", reference: "A_OOS", isSuccessParam: true },
      container
    )

    expect(result).toEqual({
      status: "error",
      reason: "order_creation_failed",
    })
    expect(capturePaymentMock).not.toHaveBeenCalled()
    expect(loggerErrorMock).toHaveBeenCalledWith(
      expect.stringContaining("CRITICAL"),
      expect.any(Error)
    )
  })
})