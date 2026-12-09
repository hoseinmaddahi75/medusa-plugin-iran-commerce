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
        `خطا در ارتباط با درگاه پرداخت زرین‌پال: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    try {
      return (await response.json()) as T
    } catch {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `پاسخ نامعتبر از درگاه پرداخت زرین‌پال (HTTP ${response.status})`
      )
    }
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await resolveZarinpalConfig(this.options_)

    if (!config.enabled) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "درگاه پرداخت زرین‌پال غیرفعال است."
      )
    }

    if (!config.sandbox && !config.merchant_id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "مرچنت کد زرین‌پال تنظیم نشده است."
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
    if (customer?.phone) {
      metadata.mobile = customer.phone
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
      const code = data?.code ?? "نامشخص"
      const details =
        describeZarinpalErrors(json.errors) || data?.message || "unknown_error"
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `خطا در ایجاد تراکنش زرین‌پال (کد ${code}): ${details}`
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

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    return {
      data: {
        ...(input.data ?? {}),
        refunded_amount: input.amount,
        refund_note: "Manual refund required via Zarinpal dashboard",
      },
    }
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    if (input.data && input.data.ref_id != null) {
      return { status: PaymentSessionStatus.AUTHORIZED, data: input.data }
    }

    if (input.data && input.data.canceled_at) {
      return { status: PaymentSessionStatus.CANCELED, data: input.data }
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
