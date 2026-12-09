import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolvePaymentGeneralConfig } from "../../../../../lib/settings-reader"
import { verifyIranPaymentWorkflow } from "../../../../../workflows"
import {
  buildCallbackRedirectUrl,
  extractQueryParam,
} from "../../redirect-helper"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const success = extractQueryParam(req.query.success)
  const trackId = extractQueryParam(req.query.trackId)

  let frontendCallbackUrl = process.env.FRONTEND_URL
    ? `${process.env.FRONTEND_URL.replace(/\/$/, "")}/checkout`
    : "http://localhost:3000/checkout"

  try {
    const general = await resolvePaymentGeneralConfig()
    frontendCallbackUrl = general.frontend_callback_url

    const { result } = await verifyIranPaymentWorkflow(req.scope).run({
      input: {
        gateway: "zibal",
        reference: trackId,
        isSuccessParam: success === "1",
      },
    })

    const redirectUrl = buildCallbackRedirectUrl(frontendCallbackUrl, {
      payment_status: result.status,
      gateway: "zibal",
      order_id: result.order_id,
      reason: result.reason,
    })

    res.redirect(302, redirectUrl)
  } catch (error) {
    console.error("Unhandled error in Zibal callback:", error)

    const redirectUrl = buildCallbackRedirectUrl(frontendCallbackUrl, {
      payment_status: "error",
      gateway: "zibal",
      reason: "verification_error",
    })

    res.redirect(302, redirectUrl)
  }
}