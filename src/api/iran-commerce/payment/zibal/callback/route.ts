import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  extractQueryParam,
  handleGatewayCallback,
} from "../../redirect-helper"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const success = extractQueryParam(req.query.success)
  const trackId = extractQueryParam(req.query.trackId)

  await handleGatewayCallback(req, res, {
    gateway: "zibal",
    reference: trackId,
    isSuccessParam: success === "1",
  })
}