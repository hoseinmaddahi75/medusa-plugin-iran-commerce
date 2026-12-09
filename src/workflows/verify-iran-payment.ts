import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { RemoteQueryFunction } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"

export interface VerifyIranPaymentInput {
  gateway: "zarinpal" | "zibal"
  reference: string
  isSuccessParam: boolean
}

export interface VerifyIranPaymentOutput {
  status: "success" | "cancelled" | "failed" | "session_not_found" | "error"
  order_id?: string
  already_completed?: boolean
  reason?: string
}

interface PaymentSessionRecord {
  id: string
  status?: string
  data?: Record<string, unknown> | null
  payment_collection?: {
    id?: string
    cart?: {
      id?: string
    } | null
  } | null
}

type QueryClient = Omit<RemoteQueryFunction, symbol>

interface CartWithOrderRecord {
  id: string
  completed_at?: string | null
  order?: {
    id?: string
  } | null
}

async function findExistingOrderIdByCart(
  query: QueryClient,
  cartId: string
): Promise<string | undefined> {
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: ["id", "completed_at", "order.id"],
    filters: { id: cartId },
  })

  const cart = (carts?.[0] ?? undefined) as CartWithOrderRecord | undefined
  return cart?.order?.id
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

export const verifyAndCompleteIranPaymentStep = createStep(
  "verify-and-complete-iran-payment-step",
  async (
    input: VerifyIranPaymentInput,
    { container }
  ): Promise<StepResponse<VerifyIranPaymentOutput>> => {
    const reference = String(input.reference ?? "").trim()

    if (!reference) {
      return new StepResponse({
        status: "failed",
        reason: "missing_reference",
      } satisfies VerifyIranPaymentOutput)
    }

    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const paymentModule = container.resolve(Modules.PAYMENT)

    let cartId: string | undefined

    try {
      const sessionFields = [
        "id",
        "status",
        "data",
        "payment_collection.id",
        "payment_collection.cart.id",
      ]

      let sessions: PaymentSessionRecord[] = []

      if (input.gateway === "zarinpal") {
        const result = await query.graph({
          entity: "payment_session",
          fields: sessionFields,
          filters: { data: { authority: reference } },
        })
        sessions = (result.data ?? []) as PaymentSessionRecord[]
      } else {
        const result = await query.graph({
          entity: "payment_session",
          fields: sessionFields,
          filters: { data: { trackIdStr: reference } },
        })
        sessions = (result.data ?? []) as PaymentSessionRecord[]

        const numericReference = Number(reference)
        if (sessions.length === 0 && Number.isFinite(numericReference)) {
          const fallbackResult = await query.graph({
            entity: "payment_session",
            fields: sessionFields,
            filters: { data: { trackId: numericReference } },
          })
          sessions = (fallbackResult.data ?? []) as PaymentSessionRecord[]
        }
      }

      const session = sessions[0]
      cartId = session?.payment_collection?.cart?.id

      if (!session || !cartId) {
        return new StepResponse({
          status: "session_not_found",
          reason: "session_not_found",
        } satisfies VerifyIranPaymentOutput)
      }

      const existingOrderId = await findExistingOrderIdByCart(query, cartId)

      if (existingOrderId) {
        return new StepResponse({
          status: "success",
          order_id: existingOrderId,
          already_completed: true,
        } satisfies VerifyIranPaymentOutput)
      }

      if (!input.isSuccessParam) {
        return new StepResponse({
          status: "cancelled",
          reason: "user_cancelled",
        } satisfies VerifyIranPaymentOutput)
      }

      const payment = await paymentModule.authorizePaymentSession(session.id, {})

      if (!payment?.id) {
        return new StepResponse({
          status: "failed",
          reason: "authorization_failed",
        } satisfies VerifyIranPaymentOutput)
      }

      try {
        await paymentModule.capturePayment({
          payment_id: payment.id,
          amount: payment.amount,
        })
      } catch (captureError) {
        const normalizedError = toError(captureError)
        try {
          const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
          logger.error(
            "Failed to capture Iran payment after authorization",
            normalizedError
          )
        } catch {
          console.error(
            "Failed to capture Iran payment after authorization",
            normalizedError
          )
        }

        return new StepResponse({
          status: "error",
          reason: "capture_failed",
        } satisfies VerifyIranPaymentOutput)
      }

      const { result: order } = await completeCartWorkflow(container).run({
        input: { id: cartId },
      })

      if (order?.id) {
        return new StepResponse({
          status: "success",
          order_id: order.id,
        } satisfies VerifyIranPaymentOutput)
      }

      return new StepResponse({
        status: "failed",
        reason: "order_creation_failed",
      } satisfies VerifyIranPaymentOutput)
    } catch (error) {
      const normalizedError = toError(error)

      if (cartId) {
        try {
          const existingOrderId = await findExistingOrderIdByCart(query, cartId)

          if (existingOrderId) {
            return new StepResponse({
              status: "success",
              order_id: existingOrderId,
              already_completed: true,
            } satisfies VerifyIranPaymentOutput)
          }
        } catch {
          // The race-condition re-query failed; fall through to the generic error.
        }
      }

      try {
        const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
        logger.error("Iran payment verification failed", normalizedError)
      } catch {
        console.error("Iran payment verification failed", normalizedError)
      }

      return new StepResponse({
        status: "error",
        reason: "verification_error",
      } satisfies VerifyIranPaymentOutput)
    }
  }
)

export const verifyIranPaymentWorkflow = createWorkflow(
  "verify-iran-payment",
  (input: VerifyIranPaymentInput) => {
    const verification = verifyAndCompleteIranPaymentStep(input)

    return new WorkflowResponse(verification)
  }
)
