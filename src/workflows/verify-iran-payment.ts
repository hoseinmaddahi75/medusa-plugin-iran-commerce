import {
  ContainerRegistrationKeys,
  MathBN,
  Modules,
} from "@medusajs/framework/utils"
import type {
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { toRial } from "../lib/currency"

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
  amount?: number | string | null
  currency_code?: string | null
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

interface LockingModuleLike {
  execute?: <T>(
    keys: string | string[],
    job: () => Promise<T>,
    args?: { timeout?: number }
  ) => Promise<T>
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

function logError(
  container: MedusaContainer,
  message: string,
  error?: Error
): void {
  try {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    logger.error(message, error)
  } catch {
    console.error(message, error)
  }
}

async function withPaymentLock<T>(
  container: MedusaContainer,
  lockKey: string,
  fn: () => Promise<T>
): Promise<T> {
  let lockingModule: LockingModuleLike | null = null

  try {
    lockingModule = container.resolve(Modules.LOCKING) as LockingModuleLike
  } catch {
    lockingModule = null
  }

  if (lockingModule && typeof lockingModule.execute === "function") {
    return lockingModule.execute(lockKey, fn, { timeout: 15 })
  }

  return fn()
}

export async function runVerifyAndCompleteIranPayment(
  input: VerifyIranPaymentInput,
  container: MedusaContainer
): Promise<VerifyIranPaymentOutput> {
  const reference = String(input.reference ?? "").trim()

  if (!reference) {
    return {
      status: "failed",
      reason: "missing_reference",
    }
  }

  const lockKey = `iran-payment:${input.gateway}:${reference}`

  return withPaymentLock(container, lockKey, async () => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const paymentModule = container.resolve(Modules.PAYMENT)

    let cartId: string | undefined

    try {
      const sessionFields = [
        "id",
        "status",
        "amount",
        "currency_code",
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
        return {
          status: "session_not_found",
          reason: "session_not_found",
        }
      }

      const existingOrderId = await findExistingOrderIdByCart(query, cartId)

      if (existingOrderId) {
        return {
          status: "success",
          order_id: existingOrderId,
          already_completed: true,
        }
      }

      if (!input.isSuccessParam) {
        return {
          status: "cancelled",
          reason: "user_cancelled",
        }
      }

      const gatewayAmount = Number(session.data?.gateway_amount ?? 0)
      if (
        session.amount != null &&
        session.currency_code &&
        gatewayAmount > 0
      ) {
        const currentSessionRial = toRial(
          MathBN.convert(session.amount).toNumber(),
          session.currency_code
        )

        if (currentSessionRial !== gatewayAmount) {
          logError(
            container,
            `[iran-commerce] Amount mismatch before verification (gateway=${input.gateway}, reference=${reference}, session_rial=${currentSessionRial}, gateway_rial=${gatewayAmount})`
          )

          return {
            status: "failed",
            reason: "amount_mismatch",
          }
        }
      }

      const payment = await paymentModule.authorizePaymentSession(session.id, {})

      if (!payment?.id) {
        return {
          status: "failed",
          reason: "authorization_failed",
        }
      }

      let order: { id?: string } | undefined

      try {
        const completed = await completeCartWorkflow(container).run({
          input: { id: cartId },
        })
        order = completed.result as { id?: string } | undefined
      } catch (completeError) {
        const raceOrderId = await findExistingOrderIdByCart(query, cartId).catch(
          () => undefined
        )

        if (raceOrderId) {
          return {
            status: "success",
            order_id: raceOrderId,
            already_completed: true,
          }
        }

        logError(
          container,
          `[iran-commerce] CRITICAL: Payment authorized at ${input.gateway} (payment_id=${payment.id}, reference=${reference}, cart_id=${cartId}) but cart completion failed. Manual reconciliation required.`,
          toError(completeError)
        )

        return {
          status: "error",
          reason: "order_creation_failed",
        }
      }

      if (!order?.id) {
        logError(
          container,
          `[iran-commerce] CRITICAL: Payment authorized at ${input.gateway} (payment_id=${payment.id}, reference=${reference}, cart_id=${cartId}) but no order ID was returned. Manual reconciliation required.`
        )

        return {
          status: "error",
          reason: "order_creation_failed",
        }
      }

      try {
        await paymentModule.capturePayment({
          payment_id: payment.id,
          amount: payment.amount,
        })
      } catch (captureError) {
        logError(
          container,
          `[iran-commerce] Order ${order.id} created after ${input.gateway} payment (payment_id=${payment.id}), but capturePayment failed. Capture manually in Medusa Admin.`,
          toError(captureError)
        )
      }

      return {
        status: "success",
        order_id: order.id,
      }
    } catch (error) {
      const normalizedError = toError(error)

      if (cartId) {
        try {
          const existingOrderId = await findExistingOrderIdByCart(query, cartId)

          if (existingOrderId) {
            return {
              status: "success",
              order_id: existingOrderId,
              already_completed: true,
            }
          }
        } catch {
        }
      }

      logError(container, "Iran payment verification failed", normalizedError)

      return {
        status: "error",
        reason: "verification_error",
      }
    }
  })
}

export const verifyAndCompleteIranPaymentStep = createStep(
  "verify-and-complete-iran-payment-step",
  async (
    input: VerifyIranPaymentInput,
    { container }
  ): Promise<StepResponse<VerifyIranPaymentOutput>> => {
    const result = await runVerifyAndCompleteIranPayment(input, container)
    return new StepResponse(result)
  }
)

export const verifyIranPaymentWorkflow = createWorkflow(
  "verify-iran-payment",
  (input: VerifyIranPaymentInput) => {
    const verification = verifyAndCompleteIranPaymentStep(input)

    return new WorkflowResponse(verification)
  }
)