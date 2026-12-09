import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import {
  decryptSecret,
  encryptSecret,
  isMaskedSecret,
  maskSecret,
} from "../../../../lib/crypto"
import { invalidateSettingsCache } from "../../../../lib/settings-reader"
import { SETTING_NAMESPACES } from "../../../../lib/types"
import { IRAN_COMMERCE_MODULE } from "../../../../modules/iran-commerce"
import type IranCommerceModuleService from "../../../../modules/iran-commerce/service"

const UpdateSettingsSchema = z.object({
  payment: z.object({
    zarinpal: z
      .object({
        enabled: z.boolean(),
        sandbox: z.boolean(),
        merchant_id: z.string().optional(),
        clear_merchant_id: z.boolean().optional(),
      })
      .optional(),
    zibal: z
      .object({
        enabled: z.boolean(),
        sandbox: z.boolean(),
        merchant_id: z.string().optional(),
        clear_merchant_id: z.boolean().optional(),
      })
      .optional(),
    general: z
      .object({
        store_name: z.string().max(120).optional(),
        backend_url: z.string().max(300).optional(),
        frontend_callback_url: z.string().max(300).optional(),
      })
      .optional(),
  }),
})

type GatewaySettingsUpdate = {
  enabled: boolean
  sandbox: boolean
  merchant_id?: string
  clear_merchant_id?: boolean
}

const ZARINPAL_DEFAULTS = {
  enabled: false,
  sandbox: false,
  merchant_id: "",
  store_name: "فروشگاه",
  backend_url: "http://localhost:9000",
  frontend_callback_url: "http://localhost:3000/checkout",
}

const ZIBAL_DEFAULTS = {
  enabled: false,
  sandbox: false,
  merchant_id: "",
  store_name: "فروشگاه",
  backend_url: "http://localhost:9000",
  frontend_callback_url: "http://localhost:3000/checkout",
}

const GENERAL_DEFAULTS = {
  store_name: "فروشگاه",
  backend_url: "http://localhost:9000",
  frontend_callback_url: "http://localhost:3000/checkout",
}

type GatewayNamespace =
  | typeof SETTING_NAMESPACES.PAYMENT_ZARINPAL
  | typeof SETTING_NAMESPACES.PAYMENT_ZIBAL

function revealMerchantId(storedValue: string | undefined): string {
  if (!storedValue) {
    return ""
  }

  try {
    return decryptSecret(storedValue)
  } catch {
    return ""
  }
}

function resolveNextMerchantId(
  existingConfig: { merchant_id?: string },
  update: GatewaySettingsUpdate
): string {
  const existingMerchantId = existingConfig.merchant_id ?? ""

  if (update.clear_merchant_id === true) {
    return ""
  }

  const incomingMerchantId = update.merchant_id

  if (
    incomingMerchantId === undefined ||
    incomingMerchantId.trim() === "" ||
    isMaskedSecret(incomingMerchantId)
  ) {
    return existingMerchantId
  }

  return encryptSecret(incomingMerchantId.trim())
}

async function saveGatewaySettings(
  service: IranCommerceModuleService,
  namespace: GatewayNamespace,
  defaults: typeof ZARINPAL_DEFAULTS,
  update: GatewaySettingsUpdate
): Promise<void> {
  const existing = await service.getNamespaceConfig(namespace, defaults)
  const merchantId = resolveNextMerchantId(existing, update)

  await service.upsertNamespaceConfig(namespace, {
    ...existing,
    enabled: update.enabled,
    sandbox: update.sandbox,
    merchant_id: merchantId,
  })
}

async function buildMaskedResponse(service: IranCommerceModuleService) {
  const [zarinpal, zibal, general] = await Promise.all([
    service.getNamespaceConfig(
      SETTING_NAMESPACES.PAYMENT_ZARINPAL,
      ZARINPAL_DEFAULTS
    ),
    service.getNamespaceConfig(SETTING_NAMESPACES.PAYMENT_ZIBAL, ZIBAL_DEFAULTS),
    service.getNamespaceConfig(
      SETTING_NAMESPACES.PAYMENT_GENERAL,
      GENERAL_DEFAULTS
    ),
  ])

  const zarinpalMerchantId = revealMerchantId(zarinpal.merchant_id)
  const zibalMerchantId = revealMerchantId(zibal.merchant_id)

  return {
    payment: {
      zarinpal: {
        enabled: Boolean(zarinpal.enabled),
        sandbox: Boolean(zarinpal.sandbox),
        merchant_id_masked: maskSecret(zarinpalMerchantId),
        has_merchant_id: zarinpalMerchantId.length > 0,
      },
      zibal: {
        enabled: Boolean(zibal.enabled),
        sandbox: Boolean(zibal.sandbox),
        merchant_id_masked: maskSecret(zibalMerchantId),
        has_merchant_id: zibalMerchantId.length > 0,
      },
      general: {
        store_name: general.store_name,
        backend_url: general.backend_url,
        frontend_callback_url: general.frontend_callback_url,
      },
    },
  }
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const iranCommerceService = req.scope.resolve<IranCommerceModuleService>(
    IRAN_COMMERCE_MODULE
  )

  return res.json(await buildMaskedResponse(iranCommerceService))
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = UpdateSettingsSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid settings payload",
      errors: parsed.error.flatten(),
    })
  }

  const iranCommerceService = req.scope.resolve<IranCommerceModuleService>(
    IRAN_COMMERCE_MODULE
  )

  const { zarinpal, zibal, general } = parsed.data.payment

  if (zarinpal) {
    await saveGatewaySettings(
      iranCommerceService,
      SETTING_NAMESPACES.PAYMENT_ZARINPAL,
      ZARINPAL_DEFAULTS,
      zarinpal
    )
  }

  if (zibal) {
    await saveGatewaySettings(
      iranCommerceService,
      SETTING_NAMESPACES.PAYMENT_ZIBAL,
      ZIBAL_DEFAULTS,
      zibal
    )
  }

  if (general) {
    const existingGeneral = await iranCommerceService.getNamespaceConfig(
      SETTING_NAMESPACES.PAYMENT_GENERAL,
      GENERAL_DEFAULTS
    )

    await iranCommerceService.upsertNamespaceConfig(
      SETTING_NAMESPACES.PAYMENT_GENERAL,
      {
        ...existingGeneral,
        ...general,
      }
    )
  }

  invalidateSettingsCache()

  return res.json(await buildMaskedResponse(iranCommerceService))
}
