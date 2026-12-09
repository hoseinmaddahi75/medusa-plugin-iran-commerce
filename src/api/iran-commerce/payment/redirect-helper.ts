import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  resolveFallbackFrontendCallbackUrl,
  resolvePaymentGeneralConfig,
} from "../../../lib/settings-reader"
import { verifyIranPaymentWorkflow } from "../../../workflows"

export interface CallbackRedirectParams {
  payment_status: string
  gateway: "zarinpal" | "zibal"
  order_id?: string
  reason?: string
}

const FALLBACK_URL = "http://localhost:3000/checkout"

export function extractQueryParam(value: unknown): string {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : ""
  }
  return typeof value === "string" ? value : ""
}

export function buildCallbackRedirectUrl(
  baseUrl: string,
  params: CallbackRedirectParams
): string {
  let url: URL

  try {
    const parsed = new URL(baseUrl)
    url =
      parsed.protocol === "http:" || parsed.protocol === "https:"
        ? parsed
        : new URL(FALLBACK_URL)
  } catch {
    url = new URL(FALLBACK_URL)
  }

  url.searchParams.set("payment_status", params.payment_status)
  url.searchParams.set("gateway", params.gateway)

  if (params.order_id) {
    url.searchParams.set("order_id", params.order_id)
  }

  if (params.reason) {
    url.searchParams.set("reason", params.reason)
  }

  return url.toString()
}

export async function handleGatewayCallback(
  req: MedusaRequest,
  res: MedusaResponse,
  input: {
    gateway: "zarinpal" | "zibal"
    reference: string
    isSuccessParam: boolean
  }
): Promise<void> {
  let frontendCallbackUrl = resolveFallbackFrontendCallbackUrl()

  try {
    const general = await resolvePaymentGeneralConfig()
    frontendCallbackUrl = general.frontend_callback_url

    const { result } = await verifyIranPaymentWorkflow(req.scope).run({ input })

    const redirectUrl = buildCallbackRedirectUrl(frontendCallbackUrl, {
      payment_status: result.status,
      gateway: input.gateway,
      order_id: result.order_id,
      reason: result.reason,
    })

    res.redirect(302, redirectUrl)
  } catch (error) {
    console.error(`Unhandled error in ${input.gateway} callback:`, error)

    const redirectUrl = buildCallbackRedirectUrl(frontendCallbackUrl, {
      payment_status: "error",
      gateway: input.gateway,
      reason: "verification_error",
    })

    res.redirect(302, redirectUrl)
  }
}