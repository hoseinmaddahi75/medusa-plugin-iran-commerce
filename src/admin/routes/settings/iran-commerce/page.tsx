import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Tabs,
  Text,
  Toaster,
  toast,
} from "@medusajs/ui"
import { useEffect, useState } from "react"

type Locale = "en" | "fa"

type GatewaySettings = {
  enabled: boolean
  sandbox: boolean
  merchant_id_masked: string
  has_merchant_id: boolean
}

type GeneralSettings = {
  store_name: string
  backend_url: string
  frontend_callback_url: string
}

type SettingsResponse = {
  payment: {
    zarinpal: GatewaySettings
    zibal: GatewaySettings
    general: GeneralSettings
  }
}

const TRANSLATIONS = {
  en: {
    title: "Iran Commerce Settings",
    subtitle: "Configure Iranian payment gateways and commerce integrations",
    loading: "Loading settings…",
    loadError: "Failed to load settings",
    saveSuccess: "Settings saved successfully",
    saveError: "Failed to save settings",
    saveButton: "Save settings",
    regionsHint:
      "Remember to also enable pp_zarinpal_zarinpal and pp_zibal_zibal under Settings → Regions for your storefront region.",
    tabs: {
      payment: "Payment Gateways",
      tapin: "Tapin Shipping",
      melipayamak: "Melipayamak SMS",
    },
    status: {
      active: "Active",
      inactive: "Inactive",
    },
    zarinpal: {
      title: "Zarinpal",
      enableLabel: "Enable Zarinpal",
      sandboxLabel: "Sandbox mode",
      merchantLabel: "Zarinpal Merchant ID",
      merchantPlaceholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      merchantHint:
        "Leave empty to keep the currently saved token. In sandbox mode, an empty or non-36-char value automatically uses the default test UUID.",
    },
    zibal: {
      title: "Zibal",
      enableLabel: "Enable Zibal",
      sandboxLabel: 'Sandbox mode (uses test merchant "zibal")',
      merchantLabel: "Zibal Merchant Token",
      merchantPlaceholder: "Enter Zibal merchant token",
      merchantHint: "Leave empty to keep the currently saved token.",
    },
    general: {
      title: "General Payment Settings (Optional)",
      storeNameLabel: "Store name (shown in gateway description)",
      storeNamePlaceholder: "My Store",
      backendUrlLabel: "Medusa backend URL (defaults to MEDUSA_BACKEND_URL)",
      backendUrlPlaceholder: "https://api.yourshop.ir",
      frontendCallbackLabel: "Frontend return URL after payment",
      frontendCallbackPlaceholder: "https://yourshop.ir/checkout",
    },
    comingSoon: {
      tapinTitle: "Tapin Shipping",
      tapinBadge: "Coming Soon — Phase 2",
      tapinDescription:
        "Tapin shipping integration (Post & Tipax rates and order registration) will be configured here in Phase 2.",
      melipayamakTitle: "Melipayamak SMS",
      melipayamakBadge: "Coming Soon — Phase 3",
      melipayamakDescription:
        "Melipayamak OTP and order notification SMS patterns will be configured here in Phase 3.",
    },
  },
  fa: {
    title: "تنظیمات تجارت ایران",
    subtitle: "پیکربندی درگاه‌های پرداخت و سرویس‌های تجارت الکترونیک ایران",
    loading: "در حال بارگذاری تنظیمات…",
    loadError: "خطا در دریافت تنظیمات",
    saveSuccess: "تنظیمات با موفقیت ذخیره شد",
    saveError: "خطا در ذخیره تنظیمات",
    saveButton: "ذخیره تنظیمات",
    regionsHint:
      "فراموش نکنید در مسیر Settings ← Regions نیز پرووایدرهای pp_zarinpal_zarinpal و pp_zibal_zibal را برای ریجن فروشگاه فعال کنید.",
    tabs: {
      payment: "درگاه‌های پرداخت",
      tapin: "حمل‌ونقل تاپین",
      melipayamak: "ملی‌پیامک",
    },
    status: {
      active: "فعال",
      inactive: "غیرفعال",
    },
    zarinpal: {
      title: "زرین‌پال (Zarinpal)",
      enableLabel: "فعال‌سازی زرین‌پال",
      sandboxLabel: "حالت آزمایشی (Sandbox)",
      merchantLabel: "مرچنت کد زرین‌پال",
      merchantPlaceholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      merchantHint:
        "خالی گذاشتن این فیلد توکن ذخیره‌شده قبلی را حفظ می‌کند. در حالت آزمایشی، مقدار خالی به صورت خودکار از مرچنت تست استاندارد استفاده می‌کند.",
    },
    zibal: {
      title: "زیبال (Zibal)",
      enableLabel: "فعال‌سازی زیبال",
      sandboxLabel: "حالت آزمایشی (Sandbox — مرچنت تست zibal)",
      merchantLabel: "توکن / مرچنت کد زیبال",
      merchantPlaceholder: "مرچنت کد زیبال را وارد کنید",
      merchantHint: "خالی گذاشتن این فیلد توکن ذخیره‌شده قبلی را حفظ می‌کند.",
    },
    general: {
      title: "تنظیمات عمومی پرداخت (اختیاری)",
      storeNameLabel: "نام فروشگاه (توضیحات درگاه)",
      storeNamePlaceholder: "فروشگاه من",
      backendUrlLabel: "آدرس بک‌اند مدوسا (پیش‌فرض از MEDUSA_BACKEND_URL)",
      backendUrlPlaceholder: "https://api.yourshop.ir",
      frontendCallbackLabel: "آدرس بازگشت فرانت‌اند پس از پرداخت",
      frontendCallbackPlaceholder: "https://yourshop.ir/checkout",
    },
    comingSoon: {
      tapinTitle: "حمل‌ونقل تاپین",
      tapinBadge: "به‌زودی — فاز ۲",
      tapinDescription:
        "اتصال به سرویس حمل‌ونقل تاپین و پیکربندی روش‌های ارسال تیپاکس و پست در فاز ۲ در همین بخش انجام می‌شود.",
      melipayamakTitle: "ملی‌پیامک",
      melipayamakBadge: "به‌زودی — فاز ۳",
      melipayamakDescription:
        "تنظیمات ارسال پیامک کد یک‌بارمصرف و الگوهای پیامکی سفارش با ملی‌پیامک در فاز ۳ در همین بخش انجام می‌شود.",
    },
  },
} as const

function detectAdminLocale(): Locale {
  if (typeof window === "undefined") {
    return "en"
  }

  const candidates = [
    document.documentElement.lang,
    window.localStorage.getItem("lng"),
    window.localStorage.getItem("i18nextLng"),
  ]

  for (const candidate of candidates) {
    if (candidate && candidate.trim()) {
      return candidate.toLowerCase().startsWith("fa") ? "fa" : "en"
    }
  }

  return "en"
}

const EMPTY_SETTINGS: SettingsResponse = {
  payment: {
    zarinpal: {
      enabled: false,
      sandbox: false,
      merchant_id_masked: "",
      has_merchant_id: false,
    },
    zibal: {
      enabled: false,
      sandbox: false,
      merchant_id_masked: "",
      has_merchant_id: false,
    },
    general: {
      store_name: "",
      backend_url: "",
      frontend_callback_url: "",
    },
  },
}

export const config = defineRouteConfig({
  label: "Iran Commerce",
})

const cardClassName =
  "rounded-lg border border-ui-border-base bg-ui-bg-base p-6 shadow-elevation-card-rest"

const IranCommerceSettingsPage = () => {
  const [locale, setLocale] = useState<Locale>(() => detectAdminLocale())
  const [settings, setSettings] = useState<SettingsResponse>(EMPTY_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [zarinpalEnabled, setZarinpalEnabled] = useState(false)
  const [zarinpalSandbox, setZarinpalSandbox] = useState(false)
  const [zarinpalMerchantId, setZarinpalMerchantId] = useState("")

  const [zibalEnabled, setZibalEnabled] = useState(false)
  const [zibalSandbox, setZibalSandbox] = useState(false)
  const [zibalMerchantId, setZibalMerchantId] = useState("")

  const [storeName, setStoreName] = useState("")
  const [backendUrl, setBackendUrl] = useState("")
  const [frontendCallbackUrl, setFrontendCallbackUrl] = useState("")

  const t = TRANSLATIONS[locale]
  const isRtl = locale === "fa"

  useEffect(() => {
    const syncLocale = () => setLocale(detectAdminLocale())
    syncLocale()

    const observer = new MutationObserver(syncLocale)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang", "dir"],
    })
    window.addEventListener("storage", syncLocale)

    return () => {
      observer.disconnect()
      window.removeEventListener("storage", syncLocale)
    }
  }, [])

  const applySettings = (data: SettingsResponse) => {
    setSettings(data)
    setZarinpalEnabled(data.payment.zarinpal.enabled)
    setZarinpalSandbox(data.payment.zarinpal.sandbox)
    setZarinpalMerchantId("")
    setZibalEnabled(data.payment.zibal.enabled)
    setZibalSandbox(data.payment.zibal.sandbox)
    setZibalMerchantId("")
    setStoreName(data.payment.general.store_name)
    setBackendUrl(data.payment.general.backend_url)
    setFrontendCallbackUrl(data.payment.general.frontend_callback_url)
  }

  useEffect(() => {
    let active = true

    const loadSettings = async () => {
      try {
        const response = await fetch("/admin/iran-commerce/settings", {
          credentials: "include",
        })

        if (!response.ok) {
          throw new Error("Failed to load settings")
        }

        const data = (await response.json()) as SettingsResponse

        if (active) {
          applySettings(data)
        }
      } catch {
        if (active) {
          toast.error(TRANSLATIONS[detectAdminLocale()].loadError)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadSettings()

    return () => {
      active = false
    }
  }, [])

  const handleSave = async () => {
    setSaving(true)

    try {
      const payload = {
        payment: {
          zarinpal: {
            enabled: zarinpalEnabled,
            sandbox: zarinpalSandbox,
            ...(zarinpalMerchantId.trim()
              ? { merchant_id: zarinpalMerchantId }
              : {}),
          },
          zibal: {
            enabled: zibalEnabled,
            sandbox: zibalSandbox,
            ...(zibalMerchantId.trim() ? { merchant_id: zibalMerchantId } : {}),
          },
          general: {
            store_name: storeName,
            backend_url: backendUrl,
            frontend_callback_url: frontendCallbackUrl,
          },
        },
      }

      const response = await fetch("/admin/iran-commerce/settings", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        throw new Error("Failed to save settings")
      }

      const data = (await response.json()) as SettingsResponse
      applySettings(data)
      toast.success(t.saveSuccess)
    } catch {
      toast.error(t.saveError)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container>
      <Toaster />
      <div dir={isRtl ? "rtl" : "ltr"} className="flex flex-col gap-y-6">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">{t.title}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t.subtitle}
          </Text>
        </div>

        {loading ? (
          <Text className="text-ui-fg-subtle">{t.loading}</Text>
        ) : (
          <Tabs defaultValue="payment">
            <Tabs.List>
              <Tabs.Trigger value="payment">{t.tabs.payment}</Tabs.Trigger>
              <Tabs.Trigger value="tapin">{t.tabs.tapin}</Tabs.Trigger>
              <Tabs.Trigger value="melipayamak">
                {t.tabs.melipayamak}
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="payment" className="pt-6">
              <div className="flex flex-col gap-y-6">
                <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle px-4 py-3">
                  <Text size="small" className="text-ui-fg-subtle">
                    {t.regionsHint}
                  </Text>
                </div>

                <div className={cardClassName}>
                  <div className="flex items-center justify-between gap-4">
                    <Heading level="h2">{t.zarinpal.title}</Heading>
                    <Badge color={zarinpalEnabled ? "green" : "grey"}>
                      {zarinpalEnabled ? t.status.active : t.status.inactive}
                    </Badge>
                  </div>

                  <div className="mt-6 flex flex-col gap-y-5">
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zarinpal-enabled">
                        {t.zarinpal.enableLabel}
                      </Label>
                      <Switch
                        id="zarinpal-enabled"
                        checked={zarinpalEnabled}
                        onCheckedChange={setZarinpalEnabled}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zarinpal-sandbox">
                        {t.zarinpal.sandboxLabel}
                      </Label>
                      <Switch
                        id="zarinpal-sandbox"
                        checked={zarinpalSandbox}
                        onCheckedChange={setZarinpalSandbox}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="zarinpal-merchant-id">
                        {t.zarinpal.merchantLabel}
                      </Label>
                      <Input
                        id="zarinpal-merchant-id"
                        type="password"
                        dir="ltr"
                        value={zarinpalMerchantId}
                        onChange={(event) =>
                          setZarinpalMerchantId(event.target.value)
                        }
                        placeholder={
                          settings.payment.zarinpal.merchant_id_masked ||
                          t.zarinpal.merchantPlaceholder
                        }
                      />
                      <Text size="small" className="text-ui-fg-subtle">
                        {t.zarinpal.merchantHint}
                      </Text>
                    </div>
                  </div>
                </div>

                <div className={cardClassName}>
                  <div className="flex items-center justify-between gap-4">
                    <Heading level="h2">{t.zibal.title}</Heading>
                    <Badge color={zibalEnabled ? "green" : "grey"}>
                      {zibalEnabled ? t.status.active : t.status.inactive}
                    </Badge>
                  </div>

                  <div className="mt-6 flex flex-col gap-y-5">
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zibal-enabled">
                        {t.zibal.enableLabel}
                      </Label>
                      <Switch
                        id="zibal-enabled"
                        checked={zibalEnabled}
                        onCheckedChange={setZibalEnabled}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zibal-sandbox">
                        {t.zibal.sandboxLabel}
                      </Label>
                      <Switch
                        id="zibal-sandbox"
                        checked={zibalSandbox}
                        onCheckedChange={setZibalSandbox}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="zibal-merchant-id">
                        {t.zibal.merchantLabel}
                      </Label>
                      <Input
                        id="zibal-merchant-id"
                        type="password"
                        dir="ltr"
                        value={zibalMerchantId}
                        onChange={(event) =>
                          setZibalMerchantId(event.target.value)
                        }
                        placeholder={
                          settings.payment.zibal.merchant_id_masked ||
                          t.zibal.merchantPlaceholder
                        }
                      />
                      <Text size="small" className="text-ui-fg-subtle">
                        {t.zibal.merchantHint}
                      </Text>
                    </div>
                  </div>
                </div>

                <div className={cardClassName}>
                  <Heading level="h2">{t.general.title}</Heading>

                  <div className="mt-6 flex flex-col gap-y-5">
                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="general-store-name">
                        {t.general.storeNameLabel}
                      </Label>
                      <Input
                        id="general-store-name"
                        value={storeName}
                        onChange={(event) => setStoreName(event.target.value)}
                        placeholder={t.general.storeNamePlaceholder}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="general-backend-url">
                        {t.general.backendUrlLabel}
                      </Label>
                      <Input
                        id="general-backend-url"
                        dir="ltr"
                        value={backendUrl}
                        onChange={(event) => setBackendUrl(event.target.value)}
                        placeholder={t.general.backendUrlPlaceholder}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="general-frontend-callback-url">
                        {t.general.frontendCallbackLabel}
                      </Label>
                      <Input
                        id="general-frontend-callback-url"
                        dir="ltr"
                        value={frontendCallbackUrl}
                        onChange={(event) =>
                          setFrontendCallbackUrl(event.target.value)
                        }
                        placeholder={t.general.frontendCallbackPlaceholder}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <Button isLoading={saving} onClick={handleSave}>
                    {t.saveButton}
                  </Button>
                </div>
              </div>
            </Tabs.Content>

            <Tabs.Content value="tapin" className="pt-6">
              <div className={cardClassName}>
                <div className="flex items-center gap-3">
                  <Heading level="h2">{t.comingSoon.tapinTitle}</Heading>
                  <Badge color="blue">{t.comingSoon.tapinBadge}</Badge>
                </div>
                <Text className="mt-3 text-ui-fg-subtle">
                  {t.comingSoon.tapinDescription}
                </Text>
              </div>
            </Tabs.Content>

            <Tabs.Content value="melipayamak" className="pt-6">
              <div className={cardClassName}>
                <div className="flex items-center gap-3">
                  <Heading level="h2">{t.comingSoon.melipayamakTitle}</Heading>
                  <Badge color="blue">{t.comingSoon.melipayamakBadge}</Badge>
                </div>
                <Text className="mt-3 text-ui-fg-subtle">
                  {t.comingSoon.melipayamakDescription}
                </Text>
              </div>
            </Tabs.Content>
          </Tabs>
        )}
      </div>
    </Container>
  )
}

export default IranCommerceSettingsPage