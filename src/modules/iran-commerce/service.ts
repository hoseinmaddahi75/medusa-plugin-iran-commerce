import { MedusaService } from "@medusajs/framework/utils"
import { IranCommerceSetting } from "./models/setting"
import type { SettingNamespace } from "../../lib/types"

class IranCommerceModuleService extends MedusaService({
  IranCommerceSetting,
}) {
  async getNamespaceConfig<T extends object>(
    namespace: SettingNamespace,
    defaults: T
  ): Promise<T> {
    const records = await this.listIranCommerceSettings({ namespace })
    const record = records[0]

    if (!record || !record.config) {
      return { ...defaults }
    }

    return {
      ...defaults,
      ...(record.config as Partial<T>),
    }
  }

  async upsertNamespaceConfig<T extends Record<string, unknown>>(
    namespace: SettingNamespace,
    config: T
  ): Promise<T> {
    const records = await this.listIranCommerceSettings({ namespace })
    const existing = records[0]

    if (existing) {
      await this.updateIranCommerceSettings({
        id: existing.id,
        config,
      })
    } else {
      await this.createIranCommerceSettings({
        namespace,
        config,
      })
    }

    return config
  }
}

export default IranCommerceModuleService
