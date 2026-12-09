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
import { resolveZarinpalConfig } from "../../lib/settings-reader"

export interface ZarinpalProviderOptions {
  merchant_id?: string
  sandbox?: boolean
  databaseUrl?: string
  backendUrl?: string
}

const SANDBOX_MERCHANT_ID = "00000000-0000-0000-0000-000000000000"
const REQUEST_TIMEOUT_MS = 15_000

interface ZarinpalEndpoints {
  requestUrl: string
  verifyUrl: string
  startPayBase: string
  merchantId: string
}

function getEndpoints(sandbox: boolean, merchantId?: string): ZarinpalEndpoints {
  if (sandbox) {
    const trimmedMerchantId = merchantId?.trim() ?? ""

    return {
      requestUrl: "https://sandbox.zarinpal.com/pg/v4/payment/request.json",
      verifyUrl: "https://sandbox.zarinpal.com/pg/v4/payment/verify.json",
      startPayBase: "https://sandbox.zarinpal.com/pg/StartPay/",
      merchantId:
        trimmedMerchantId.length === 36
          ? trimmedMerchantId
          : SANDBOX_MERCHANT_ID,
    }
  }

  return {
    requestUrl: "https://payment.zarinpal.com/pg/v4/payment/request.json",
    verifyUrl: "https://payment.zarinpal.com/pg/v4/payment/verify.json",
    startPayBase: "https://payment.zarinpal.com/pg/StartPay/",
    merchantId: merchantId ?? "",
  }
}

export function normalizeIranMobile(phone?: string | null): string | undefined {
  if (!phone) {
    return undefined
  }

  const ascii = phone
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/[\s\-()]/g, "")

  let normalized = ascii
  if (normalized.startsWith("+98")) {
    normalized = `0${normalized.slice(3)}`
  } else if (normalized.startsWith("0098")) {
    normalized = `0${normalized.slice(4)}`
  } else if (normalized.startsWith("98") && normalized.length === 12) {
    normalized = `0${normalized.slice(2)}`
  }

  return /^09\d{9}$/.test(normalized) ? normalized : undefined
}

interface ZarinpalErrorPayload {
  code?: number
  message?: string
}

interface ZarinpalRequestResponse {
  data?: {
    code?: number
    authority?: string
    message?: string
  }
  errors?: ZarinpalErrorPayload | ZarinpalErrorPayload[]
}

interface ZarinpalVerifyResponse {
  data?: {
    code?: number
    ref_id?: number
    card_pan?: string
    fee?: number
    message?: string
  }
  errors?: ZarinpalErrorPayload | ZarinpalErrorPayload[]
}

function describeZarinpalErrors(errors: unknown): string {
  if (!errors) {
    return ""
  }
  if (typeof errors === "string") {
    return errors
  }
  if (typeof errors === "object" && "message" in errors) {
    return String((errors as ZarinpalErrorPayload).message ?? "")
  }
  try {
    return JSON.stringify(errors)
  } catch {
    return String(errors)
  }
}

class ZarinpalPaymentProvider extends AbstractPaymentProvider<ZarinpalProviderOptions> {
  static identifier = "zarinpal"

  protected options_: ZarinpalProviderOptions

  constructor(container: Record<string, unknown>, options?: ZarinpalProviderOptions) {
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
        `Failed to communicate with Zarinpal gateway: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    try {
      return (await response.json()) as T
    } catch {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Invalid response from Zarinpal gateway (HTTP ${response.status})`
      )
    }
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await resolveZarinpalConfig(this.options_)

    if (!config.enabled) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Zarinpal payment gateway is disabled."
      )
    }

    if (!config.sandbox && !config.merchant_id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Zarinpal merchant ID is not configured."
      )
    }

    const amountInRial = toRial(
      MathBN.convert(input.amount).toNumber(),
      input.currency_code
    )
    assertValidGatewayAmount(amountInRial)

    const endpoints = getEndpoints(config.sandbox, config.merchant_id)
    const callbackUrl = `${config.backend_url}/iran-commerce/payment/zarinpal/callback`

    const body: Record<string, unknown> = {
      merchant_id: endpoints.merchantId,
      amount: amountInRial,
      currency: "IRR",
      description: `پرداخت سفارش - ${config.store_name}`,
      callback_url: callbackUrl,
    }

    const customer = input.context?.customer
    const metadata: Record<string, string> = {}
    if (customer?.email) {
      metadata.email = customer.email
    }
    const mobile = normalizeIranMobile(customer?.phone)
    if (mobile) {
      metadata.mobile = mobile
    }
    if (Object.keys(metadata).length > 0) {
      body.metadata = metadata
    }

    const json = await this.requestJson<ZarinpalRequestResponse>(
      endpoints.requestUrl,
      body
    )

    const data = json.data
    if (!data || data.code !== 100 || !data.authority) {
      const code = data?.code ?? "unknown"
      const details =
        describeZarinpalErrors(json.errors) || data?.message || "unknown_error"
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Failed to create Zarinpal payment transaction (code ${code}): ${details}`
      )
    }

    const authority = String(data.authority)

    return {
      id: authority,
      data: {
        gateway: "zarinpal",
        authority,
        payment_url: `${endpoints.startPayBase}${authority}`,
        gateway_amount: amountInRial,
        currency: "IRR",
        sandbox: config.sandbox,
      },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const sessionData = (input.data ?? {}) as Record<string, unknown>
    const authority = String(sessionData.authority ?? "")
    const expectedAmount = Number(sessionData.gateway_amount ?? 0)

    if (!authority || !expectedAmount) {
      return { status: PaymentSessionStatus.ERROR, data: sessionData }
    }

    const config = await resolveZarinpalConfig(this.options_)
    const useSandbox =
      typeof sessionData.sandbox === "boolean" ? sessionData.sandbox : config.sandbox
    const endpoints = getEndpoints(useSandbox, config.merchant_id)

    const json = await this.requestJson<ZarinpalVerifyResponse>(
      endpoints.verifyUrl,
      {
        merchant_id: endpoints.merchantId,
        amount: expectedAmount,
        authority,
      }
    )

    const data = json.data
    if (data && (data.code === 100 || data.code === 101)) {
      return {
        status: PaymentSessionStatus.AUTHORIZED,
        data: {
          ...sessionData,
          ref_id: data.ref_id,
          card_pan: data.card_pan ?? null,
          fee: data.fee ?? null,
          verified_code: data.code,
        },
      }
    }

    return {
      status: PaymentSessionStatus.ERROR,
      data: {
        ...sessionData,
        verify_error: json.errors ?? data ?? "verification_failed",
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
      "Automatic refunds are not supported by Zarinpal. Process refunds manually via the Zarinpal dashboard."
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
      typeof existingData.authority === "string" &&
      existingData.authority.length > 0 &&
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

    if (input.data?.ref_id != null) {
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

export default ZarinpalPaymentProvider