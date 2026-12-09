import { Module } from "@medusajs/framework/utils"
import IranCommerceModuleService from "./service"

export const IRAN_COMMERCE_MODULE = "iranCommerce"

export default Module(IRAN_COMMERCE_MODULE, {
  service: IranCommerceModuleService,
})

export { IranCommerceModuleService }