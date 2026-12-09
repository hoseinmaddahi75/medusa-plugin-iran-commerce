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