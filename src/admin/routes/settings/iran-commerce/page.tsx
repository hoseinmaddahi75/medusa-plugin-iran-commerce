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
  label: "تجارت ایران",
})

const cardClassName =
  "rounded-lg border border-ui-border-base bg-ui-bg-base p-6 shadow-elevation-card-rest"

const IranCommerceSettingsPage = () => {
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
          toast.error("خطا در دریافت تنظیمات")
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
      toast.success("تنظیمات با موفقیت ذخیره شد")
    } catch {
      toast.error("خطا در ذخیره تنظیمات")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container>
      <Toaster />
      <div dir="rtl" className="flex flex-col gap-y-6">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">تنظیمات تجارت ایران</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            پیکربندی درگاه‌های پرداخت و سرویس‌های جانبی فروشگاه
          </Text>
        </div>

        {loading ? (
          <Text className="text-ui-fg-subtle">در حال بارگذاری تنظیمات…</Text>
        ) : (
          <Tabs defaultValue="payment">
            <Tabs.List>
              <Tabs.Trigger value="payment">درگاه‌های پرداخت</Tabs.Trigger>
              <Tabs.Trigger value="tapin">حمل‌ونقل تاپین</Tabs.Trigger>
              <Tabs.Trigger value="melipayamak">ملی‌پیامک</Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="payment" className="pt-6">
              <div className="flex flex-col gap-y-6">
                <div className={cardClassName}>
                  <div className="flex items-center justify-between gap-4">
                    <Heading level="h2">کارت زرین‌پال (Zarinpal)</Heading>
                    <Badge color={zarinpalEnabled ? "green" : "grey"}>
                      {zarinpalEnabled ? "فعال" : "غیرفعال"}
                    </Badge>
                  </div>

                  <div className="mt-6 flex flex-col gap-y-5">
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zarinpal-enabled">
                        فعال‌سازی زرین‌پال
                      </Label>
                      <Switch
                        id="zarinpal-enabled"
                        checked={zarinpalEnabled}
                        onCheckedChange={setZarinpalEnabled}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zarinpal-sandbox">
                        حالت آزمایشی (Sandbox)
                      </Label>
                      <Switch
                        id="zarinpal-sandbox"
                        checked={zarinpalSandbox}
                        onCheckedChange={setZarinpalSandbox}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="zarinpal-merchant-id">
                        توکن / مرچنت کد زرین‌پال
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
                          "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        }
                      />
                      <Text size="small" className="text-ui-fg-subtle">
                        در صورت ذخیره قبلی، خالی گذاشتن این فیلد توکن فعلی را
                        حفظ می‌کند.
                      </Text>
                    </div>
                  </div>
                </div>

                <div className={cardClassName}>
                  <div className="flex items-center justify-between gap-4">
                    <Heading level="h2">کارت زیبال (Zibal)</Heading>
                    <Badge color={zibalEnabled ? "green" : "grey"}>
                      {zibalEnabled ? "فعال" : "غیرفعال"}
                    </Badge>
                  </div>

                  <div className="mt-6 flex flex-col gap-y-5">
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zibal-enabled">فعال‌سازی زیبال</Label>
                      <Switch
                        id="zibal-enabled"
                        checked={zibalEnabled}
                        onCheckedChange={setZibalEnabled}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="zibal-sandbox">
                        حالت آزمایشی (Sandbox — مرچنت تست zibal)
                      </Label>
                      <Switch
                        id="zibal-sandbox"
                        checked={zibalSandbox}
                        onCheckedChange={setZibalSandbox}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="zibal-merchant-id">
                        توکن / مرچنت کد زیبال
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
                          "مرچنت کد زیبال را وارد کنید"
                        }
                      />
                      <Text size="small" className="text-ui-fg-subtle">
                        در صورت ذخیره قبلی، خالی گذاشتن این فیلد توکن فعلی را
                        حفظ می‌کند.
                      </Text>
                    </div>
                  </div>
                </div>

                <div className={cardClassName}>
                  <Heading level="h2">تنظیمات عمومی پرداخت (اختیاری)</Heading>

                  <div className="mt-6 flex flex-col gap-y-5">
                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="general-store-name">
                        نام فروشگاه (توضیحات درگاه)
                      </Label>
                      <Input
                        id="general-store-name"
                        value={storeName}
                        onChange={(event) => setStoreName(event.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="general-backend-url">
                        آدرس بک‌اند مدوسا (اختیاری — پیش‌فرض از env)
                      </Label>
                      <Input
                        id="general-backend-url"
                        dir="ltr"
                        value={backendUrl}
                        onChange={(event) => setBackendUrl(event.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor="general-frontend-callback-url">
                        آدرس بازگشت فرانت‌اند پس از پرداخت
                      </Label>
                      <Input
                        id="general-frontend-callback-url"
                        dir="ltr"
                        value={frontendCallbackUrl}
                        onChange={(event) =>
                          setFrontendCallbackUrl(event.target.value)
                        }
                        placeholder="https://yourshop.ir/checkout"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <Button isLoading={saving} onClick={handleSave}>
                    ذخیره تنظیمات
                  </Button>
                </div>
              </div>
            </Tabs.Content>

            <Tabs.Content value="tapin" className="pt-6">
              <div className={cardClassName}>
                <div className="flex items-center gap-3">
                  <Heading level="h2">حمل‌ونقل تاپین</Heading>
                  <Badge color="blue">به‌زودی — فاز ۲</Badge>
                </div>
                <Text className="mt-3 text-ui-fg-subtle">
                  اتصال به سرویس حمل‌ونقل تاپین و پیکربندی روش‌های ارسال تیپاکس
                  و پست در فاز ۲ در همین بخش انجام می‌شود.
                </Text>
              </div>
            </Tabs.Content>

            <Tabs.Content value="melipayamak" className="pt-6">
              <div className={cardClassName}>
                <div className="flex items-center gap-3">
                  <Heading level="h2">ملی‌پیامک</Heading>
                  <Badge color="blue">به‌زودی — فاز ۳</Badge>
                </div>
                <Text className="mt-3 text-ui-fg-subtle">
                  تنظیمات ارسال پیامک کد یک‌بارمصرف و الگوهای پیامکی سفارش
                  با ملی‌پیامک در فاز ۳ در همین بخش انجام می‌شود.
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
