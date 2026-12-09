export interface CallbackRedirectParams {
  payment_status: string
  gateway: "zarinpal" | "zibal"
  order_id?: string
  reason?: string
}

const FALLBACK_URL = "http://localhost:3000/checkout"

export function buildCallbackRedirectUrl(
  baseUrl: string,
  params: CallbackRedirectParams
): string {
  let url: URL

  try {
    url = new URL(baseUrl)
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
