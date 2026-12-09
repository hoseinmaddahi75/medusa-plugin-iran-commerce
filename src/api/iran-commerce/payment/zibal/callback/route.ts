import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolvePaymentGeneralConfig } from "../../../../../lib/settings-reader"
import { verifyIranPaymentWorkflow } from "../../../../../workflows"
import { buildCallbackRedirectUrl } from "../../redirect-helper"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const success = String(req.query.success ?? "")
  const trackId = String(req.query.trackId ?? "")

  const general = await resolvePaymentGeneralConfig()

  const { result } = await verifyIranPaymentWorkflow(req.scope).run({
    input: {
      gateway: "zibal",
      reference: trackId,
      isSuccessParam: success === "1",
    },
  })

  const redirectUrl = buildCallbackRedirectUrl(general.frontend_callback_url, {
    payment_status: result.status,
    gateway: "zibal",
    order_id: result.order_id,
    reason: result.reason,
  })

  res.redirect(302, redirectUrl)
}
