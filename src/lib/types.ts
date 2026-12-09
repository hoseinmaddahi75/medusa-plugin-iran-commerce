export const SETTING_NAMESPACES = {
  PAYMENT_ZARINPAL: "payment.zarinpal",
  PAYMENT_ZIBAL: "payment.zibal",
  PAYMENT_GENERAL: "payment.general",
  SHIPPING_TAPIN: "shipping.tapin",
  NOTIFICATION_MELIPAYAMAK: "notification.melipayamak",
} as const;

export type SettingNamespace = typeof SETTING_NAMESPACES[keyof typeof SETTING_NAMESPACES];

export interface ZarinpalSettings {
  enabled: boolean;
  merchant_id: string;
  sandbox: boolean;
}

export interface ZibalSettings {
  enabled: boolean;
  merchant_id: string;
  sandbox: boolean;
}

export interface PaymentGeneralSettings {
  store_name: string;
  backend_url: string;
  frontend_callback_url: string;
}

export interface TapinSettings {
  enabled: boolean;
  token: string;
  shop_id: string;
}

export interface MelipayamakSettings {
  enabled: boolean;
  username: string;
  password: string;
  store_name: string;
  patterns: Record<string, string>;
}

export const DEFAULT_ZARINPAL_SETTINGS = {
  enabled: false,
  merchant_id: "",
  sandbox: true,
};

export const DEFAULT_ZIBAL_SETTINGS = {
  enabled: false,
  merchant_id: "",
  sandbox: true,
};

export const DEFAULT_PAYMENT_GENERAL_SETTINGS = {
  store_name: "فروشگاه",
  backend_url: "",
  frontend_callback_url: "",
};

export interface MaskedGatewaySettings {
  enabled: boolean;
  sandbox: boolean;
  merchant_id_masked: string;
  has_merchant_id: boolean;
}