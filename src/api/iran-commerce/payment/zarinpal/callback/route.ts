import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  extractQueryParam,
  handleGatewayCallback,
} from "../../redirect-helper"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const status = extractQueryParam(req.query.Status)
  const authority = extractQueryParam(req.query.Authority)

  await handleGatewayCallback(req, res, {
    gateway: "zarinpal",
    reference: authority,
    isSuccessParam: status === "OK",
  })
}