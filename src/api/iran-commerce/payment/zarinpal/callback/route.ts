import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolvePaymentGeneralConfig } from "../../../../../lib/settings-reader"
import { verifyIranPaymentWorkflow } from "../../../../../workflows"
import { buildCallbackRedirectUrl } from "../../redirect-helper"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const status = String(req.query.Status ?? "")
  const authority = String(req.query.Authority ?? "")

  const general = await resolvePaymentGeneralConfig()

  const { result } = await verifyIranPaymentWorkflow(req.scope).run({
    input: {
      gateway: "zarinpal",
      reference: authority,
      isSuccessParam: status === "OK",
    },
  })

  const redirectUrl = buildCallbackRedirectUrl(general.frontend_callback_url, {
    payment_status: result.status,
    gateway: "zarinpal",
    order_id: result.order_id,
    reason: result.reason,
  })

  res.redirect(302, redirectUrl)
}
