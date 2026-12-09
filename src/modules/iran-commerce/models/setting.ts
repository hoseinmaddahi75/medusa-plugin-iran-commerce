import { model } from "@medusajs/framework/utils"

export const IranCommerceSetting = model.define("iran_commerce_setting", {
  id: model.id().primaryKey(),
  namespace: model.text().unique(),
  config: model.json(),
})