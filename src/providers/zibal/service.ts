import {
  AbstractPaymentProvider,
  MathBN,
  MedusaError,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils"
import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import { assertValidGatewayAmount, toRial } from "../../lib/currency"
import { resolveZibalConfig } from "../../lib/settings-reader"

export interface ZibalProviderOptions {
  merchant_id?: string
  sandbox?: boolean
  databaseUrl?: string
  backendUrl?: string
}

const REQUEST_URL = "https://gateway.zibal.ir/v1/request"
const VERIFY_URL = "https://gateway.zibal.ir/v1/verify"
const START_PAY_BASE = "https://gateway.zibal.ir/start/"
const SANDBOX_MERCHANT = "zibal"
const REQUEST_TIMEOUT_MS = 15_000

interface ZibalRequestResponse {
  result?: number
  trackId?: number
  message?: string
}

interface ZibalVerifyResponse {
  result?: number
  amount?: number
  refNumber?: string | number
  cardNumber?: string
  paidAt?: string
  message?: string
}

class ZibalPaymentProvider extends AbstractPaymentProvider<ZibalProviderOptions> {
  static identifier = "zibal"

  protected options_: ZibalProviderOptions

  constructor(container: Record<string, unknown>, options?: ZibalProviderOptions) {
    super(container, options)
    this.options_ = options ?? {}
  }

  private async requestJson<T>(
    url: string,
    body: Record<string, unknown>
  ): Promise<T> {
    let response: Response

    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (error) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Failed to communicate with Zibal gateway: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    try {
      return (await response.json()) as T
    } catch {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Invalid response from Zibal gateway (HTTP ${response.status})`
      )
    }
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await resolveZibalConfig(this.options_)

    if (!config.enabled) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Zibal payment gateway is disabled."
      )
    }

    if (!config.sandbox && !config.merchant_id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Zibal merchant token is not configured."
      )
    }

    const amountInRial = toRial(
      MathBN.convert(input.amount).toNumber(),
      input.currency_code
    )
    assertValidGatewayAmount(amountInRial)

    const merchant = config.sandbox ? SANDBOX_MERCHANT : config.merchant_id
    const callbackUrl = `${config.backend_url}/iran-commerce/payment/zibal/callback`

    const json = await this.requestJson<ZibalRequestResponse>(REQUEST_URL, {
      merchant,
      amount: amountInRial,
      callbackUrl,
      description: `پرداخت سفارش - ${config.store_name}`,
    })

    if (json.result !== 100 || !json.trackId) {
      const result = json.result ?? "unknown"
      const details = json.message || "unknown_error"
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Failed to create Zibal payment transaction (result ${result}): ${details}`
      )
    }

    const trackId = Number(json.trackId)

    return {
      id: String(json.trackId),
      data: {
        gateway: "zibal",
        trackId,
        trackIdStr: String(json.trackId),
        payment_url: `${START_PAY_BASE}${json.trackId}`,
        gateway_amount: amountInRial,
        currency: "IRR",
        sandbox: config.sandbox,
      },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const sessionData = (input.data ?? {}) as Record<string, unknown>
    const trackId = Number(sessionData.trackId)
    const expectedAmount = Number(sessionData.gateway_amount ?? 0)

    if (!Number.isFinite(trackId) || trackId <= 0) {
      return { status: PaymentSessionStatus.ERROR, data: sessionData }
    }

    const config = await resolveZibalConfig(this.options_)
    const useSandbox =
      typeof sessionData.sandbox === "boolean" ? sessionData.sandbox : config.sandbox
    const merchant = useSandbox ? SANDBOX_MERCHANT : config.merchant_id

    const json = await this.requestJson<ZibalVerifyResponse>(VERIFY_URL, {
      merchant,
      trackId,
    })

    if (json && (json.result === 100 || json.result === 201)) {
      if (
        typeof json.amount === "number" &&
        expectedAmount > 0 &&
        json.amount !== expectedAmount
      ) {
        return {
          status: PaymentSessionStatus.ERROR,
          data: {
            ...sessionData,
            verify_error: "amount_mismatch",
            returned_amount: json.amount,
          },
        }
      }

      return {
        status: PaymentSessionStatus.AUTHORIZED,
        data: {
          ...sessionData,
          refNumber: json.refNumber ?? null,
          cardNumber: json.cardNumber ?? null,
          paidAt: json.paidAt ?? null,
          verified_result: json.result,
        },
      }
    }

    return {
      status: PaymentSessionStatus.ERROR,
      data: {
        ...sessionData,
        verify_error: json?.message ?? json?.result ?? "verification_failed",
      },
    }
  }

  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return {
      data: {
        ...(input.data ?? {}),
        captured_at: new Date().toISOString(),
      },
    }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return {
      data: {
        ...(input.data ?? {}),
        canceled_at: new Date().toISOString(),
      },
    }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async refundPayment(_input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Automatic refunds are not supported by Zibal. Process refunds manually via the Zibal dashboard."
    )
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const existingData = (input.data ?? {}) as Record<string, unknown>
    const existingAmount = Number(existingData.gateway_amount ?? 0)
    const newAmountInRial = toRial(
      MathBN.convert(input.amount).toNumber(),
      input.currency_code
    )

    if (
      existingAmount === newAmountInRial &&
      Number.isFinite(Number(existingData.trackId)) &&
      Number(existingData.trackId) > 0 &&
      typeof existingData.payment_url === "string" &&
      existingData.payment_url.length > 0
    ) {
      return { data: existingData }
    }

    const initiated = await this.initiatePayment({
      amount: input.amount,
      currency_code: input.currency_code,
      context: input.context,
      data: input.data,
    })

    return { data: initiated.data }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    if (input.data?.canceled_at) {
      return { status: PaymentSessionStatus.CANCELED, data: input.data }
    }

    if (input.data?.captured_at) {
      return { status: PaymentSessionStatus.CAPTURED, data: input.data }
    }

    if (input.data?.refNumber != null) {
      return { status: PaymentSessionStatus.AUTHORIZED, data: input.data }
    }

    return { status: PaymentSessionStatus.PENDING, data: input.data }
  }

  async getWebhookActionAndData(
    _payload: ProviderWebhookPayload["payload"]
  ): Promise<WebhookActionResult> {
    return { action: PaymentActions.NOT_SUPPORTED }
  }
}

export default ZibalPaymentProvider