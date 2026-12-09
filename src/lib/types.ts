export const SETTING_NAMESPACES = {
  PAYMENT_ZARINPAL: "payment.zarinpal",
  PAYMENT_ZIBAL: "payment.zibal",
  PAYMENT_GENERAL: "payment.general",
} as const

export type SettingNamespace =
  (typeof SETTING_NAMESPACES)[keyof typeof SETTING_NAMESPACES]

export interface ZarinpalSettings {
  enabled: boolean
  merchant_id: string
  sandbox: boolean
}

export interface ZibalSettings {
  enabled: boolean
  merchant_id: string
  sandbox: boolean
}

export interface PaymentGeneralSettings {
  store_name: string
  backend_url: string
  frontend_callback_url: string
}

export interface MaskedGatewaySettings {
  enabled: boolean
  sandbox: boolean
  merchant_id_masked: string
  has_merchant_id: boolean
}