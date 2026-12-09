import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import ZibalPaymentProvider from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [ZibalPaymentProvider],
})
