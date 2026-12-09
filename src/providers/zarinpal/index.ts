import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import ZarinpalPaymentProvider from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [ZarinpalPaymentProvider],
})
