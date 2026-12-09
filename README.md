# medusa-plugin-iran-commerce

**English** | **[فارسی (راهنمای فارسی)](#persian)**

Iranian e-commerce plugin for **Medusa v2.16+** with **Zarinpal (v4)** and **Zibal (v1)** payment gateways, encrypted runtime settings, automatic `IRR`/`IRT` conversion, and a built-in Admin settings page (English by default, automatically switches to Persian/RTL when Medusa Admin is in Persian).

افزونه تجارت الکترونیک ایران برای **Medusa v2.16+** شامل درگاه‌های پرداخت **زرین‌پال (v4)** و **زیبال (v1)**، ذخیره رمزنگاری‌شده توکن‌ها، تبدیل خودکار ریال و تومان و صفحه تنظیمات داخلی ادمین (پیش‌فرض انگلیسی و سوییچ خودکار به فارسی/راست‌چین).

---

<a id="english"></a>

## Features

- **Zarinpal (v4) & Zibal (v1):** Full Sandbox and Production support.
- **Zero-Restart Admin Settings:** Enable/disable gateways, toggle sandbox mode, and update merchant tokens directly from **Settings → Iran Commerce**.
- **Auto i18n (EN / FA):** English (`LTR`) by default; switches automatically to Persian (`RTL`) when the Medusa Admin language is Persian.
- **Encrypted Credentials:** Merchant tokens are encrypted at rest with `AES-256-GCM` and returned masked in admin APIs.
- **Automatic Currency Conversion:** Supports both `irr` (Rial) and `irt` (Toman × 10).
- **Idempotent Callbacks:** Dedicated bank callback routes outside `/store` and `/admin` prevent duplicate orders or double verification.

---

## Quick Start (4 Steps)

### 1. Install

```bash
npm install medusa-plugin-iran-commerce
```

> Requires Medusa `2.16.x` and Node.js `20+`.

### 2. Register in `medusa-config.ts`

```ts
import { defineConfig } from "@medusajs/framework/utils"

export default defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    // ...
  },

  plugins: [
    {
      resolve: "medusa-plugin-iran-commerce",
      options: {},
    },
  ],

  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "medusa-plugin-iran-commerce/providers/zarinpal",
            id: "zarinpal",
            options: {},
          },
          {
            resolve: "medusa-plugin-iran-commerce/providers/zibal",
            id: "zibal",
            options: {},
          },
        ],
      },
    },
  ],
})
```

### 3. Run Database Migration

```bash
npx medusa db:migrate
```

### 4. Enable & Configure in Medusa Admin

1. Go to **Settings → Regions**, open your storefront region, and enable `pp_zarinpal_zarinpal` and/or `pp_zibal_zibal`.
2. Go to **Settings → Iran Commerce**, enable your gateway(s), enter merchant tokens (or turn on **Sandbox mode** for testing), set your frontend return URL, and save.

---

## Optional Environment Variables

No extra `.env` variables are required to get started—the plugin automatically reuses Medusa's `DATABASE_URL`, `MEDUSA_BACKEND_URL`, and `JWT_SECRET`/`COOKIE_SECRET`.

For production, setting a dedicated encryption key is recommended:

```env
IRAN_COMMERCE_SECRET=your-long-stable-random-secret

# Optional fallbacks (overridden by Admin UI settings):
MEDUSA_BACKEND_URL=https://api.yourshop.ir
FRONTEND_URL=https://yourshop.ir
ZARINPAL_MERCHANT_ID=
ZIBAL_MERCHANT_ID=
```

> Keep `IRAN_COMMERCE_SECRET` constant once set; changing it invalidates previously encrypted tokens stored in the database.

---

## Storefront Integration

### 1. Redirect Customer to the Gateway

Create a payment session using Medusa's standard Store API (`POST /store/payment-collections/:id/payment-sessions`) with `pp_zarinpal_zarinpal` or `pp_zibal_zibal`, then redirect to `session.data.payment_url`:

```ts
const session = paymentCollection.payment_sessions?.find(
  (s) =>
    s.provider_id === "pp_zarinpal_zarinpal" ||
    s.provider_id === "pp_zibal_zibal"
)

const paymentUrl = session?.data?.payment_url as string | undefined

if (paymentUrl) {
  window.location.href = paymentUrl
}
```

### 2. Handle the Return URL

The plugin verifies, captures, and completes the cart on `/iran-commerce/payment/{zarinpal|zibal}/callback`, then redirects the browser to your configured frontend return URL with:

```text
?payment_status=success|cancelled|failed|error
&gateway=zarinpal|zibal
&order_id=order_...
&reason=...
```

```ts
const params = new URLSearchParams(window.location.search)
const status = params.get("payment_status")
const orderId = params.get("order_id")
const reason = params.get("reason")

if (status === "success" && orderId) {
  window.location.href = `/order/confirmed/${orderId}`
} else if (status === "cancelled") {
  // Customer cancelled at the bank page
} else if (status === "failed" || status === "error") {
  console.error("Payment failed:", reason)
}
```

Safe machine-readable `reason` values: `missing_reference`, `session_not_found`, `user_cancelled`, `authorization_failed`, `capture_failed`, `verification_error`.

### Gateway Notes

- **Idempotency:** Repeat callback hits for an already-completed cart return `payment_status=success` with the existing `order_id`.
- **Zarinpal:** Accepts verify codes `100` and `101`. In sandbox mode, an empty or non-36-char merchant ID automatically falls back to `00000000-0000-0000-0000-000000000000`.
- **Zibal:** Accepts verify codes `100` and `201`, validates the returned amount against the stored session amount (`amount_mismatch`), and automatically uses `"zibal"` in sandbox mode.

---

## Admin API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/admin/iran-commerce/settings` | Fetch masked gateway settings and general config |
| `POST` | `/admin/iran-commerce/settings` | Update settings (empty token preserves existing value; `clear_merchant_id: true` clears it) |

---

## Roadmap

- [x] **Phase 1:** Zarinpal & Zibal payment providers, encrypted settings module, and bilingual Admin UI.
- [ ] **Phase 2:** Tapin shipping provider (Post & Tipax) and location/rate endpoints.
- [ ] **Phase 3:** Melipayamak OTP and order notification SMS patterns.

## License

MIT

---

<a id="persian"></a>

<div dir="rtl">

# راهنمای فارسی — medusa-plugin-iran-commerce

[بازگشت به نسخه انگلیسی (English)](#english)

افزونه تجارت ایران برای **Medusa v2.16+** با پشتیبانی از درگاه‌های پرداخت **زرین‌پال (نسخه ۴)** و **زیبال (نسخه ۱)**، ذخیره رمزنگاری‌شده توکن‌ها، تبدیل خودکار ریال/تومان و صفحه تنظیمات ادمین (پیش‌فرض انگلیسی و سوییچ خودکار به فارسی و راست‌چین با زبان پنل مدوسا).

## امکانات

- **درگاه‌های زرین‌پال (v4) و زیبال (v1):** پشتیبانی کامل از حالت آزمایشی (Sandbox) و عملیاتی (Production).
- **تنظیمات داینامیک در ادمین:** مدیریت فعال‌سازی، سندباکس، مرچنت کد و آدرس بازگشت از مسیر **Settings ← Iran Commerce** بدون نیاز به ری‌استارت سرور.
- **دوزبانه خودکار (انگلیسی / فارسی):** در پنل انگلیسی به صورت LTR و در پنل فارسی به صورت خودکار فارسی و RTL نمایش داده می‌شود.
- **ذخیره‌سازی امن توکن‌ها:** رمزنگاری مرچنت کدها با `AES-256-GCM` و نمایش ماسک‌شده در پاسخ‌های API.
- **تبدیل خودکار ارز:** ارسال مستقیم `irr` (ریال) و تبدیل خودکار `irt` (تومان × ۱۰).
- **کالبک ایمن و Idempotent:** مسیرهای اختصاصی بازگشت بانک خارج از `/store` و `/admin` با جلوگیری از ثبت سفارش تکراری.

---

## راه‌اندازی سریع (در ۴ مرحله)

### ۱. نصب پکیج

</div>

```bash
npm install medusa-plugin-iran-commerce
```

<div dir="rtl">

> نیازمند Medusa نسخه `2.16.x` و Node.js نسخه `20+`.

### ۲. معرفی در `medusa-config.ts`

</div>

```ts
import { defineConfig } from "@medusajs/framework/utils"

export default defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    // ...
  },

  plugins: [
    {
      resolve: "medusa-plugin-iran-commerce",
      options: {},
    },
  ],

  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "medusa-plugin-iran-commerce/providers/zarinpal",
            id: "zarinpal",
            options: {},
          },
          {
            resolve: "medusa-plugin-iran-commerce/providers/zibal",
            id: "zibal",
            options: {},
          },
        ],
      },
    },
  ],
})
```

<div dir="rtl">

### ۳. اجرای مایگریشن دیتابیس

</div>

```bash
npx medusa db:migrate
```

<div dir="rtl">

### ۴. فعال‌سازی و پیکربندی در پنل ادمین

1. به **Settings ← Regions** بروید، ریجن فروشگاه را باز کنید و `pp_zarinpal_zarinpal` و/یا `pp_zibal_zibal` را فعال و ذخیره کنید.
2. به **Settings ← Iran Commerce** بروید، درگاه مورد نظر را روشن کنید، مرچنت کد را وارد نمایید (یا برای تست، **حالت آزمایشی** را روشن کنید)، آدرس بازگشت فرانت‌اند را وارد کرده و ذخیره کنید.

---

## متغیرهای محیطی (اختیاری)

برای شروع نیازی به اضافه کردن متغیر جدید در `.env` نیست؛ پلاگین به‌طور خودکار از `DATABASE_URL`، `MEDUSA_BACKEND_URL` و `JWT_SECRET`/`COOKIE_SECRET` خود مدوسا استفاده می‌کند.

در محیط پروداکشن توصیه می‌شود یک کلید اختصاصی و ثابت برای رمزنگاری تعریف کنید:

</div>

```env
IRAN_COMMERCE_SECRET=your-long-stable-random-secret

# مقادیر جایگزین اختیاری (در صورت تنظیم در پنل ادمین، مقدار پنل اولویت دارد):
MEDUSA_BACKEND_URL=https://api.yourshop.ir
FRONTEND_URL=https://yourshop.ir
ZARINPAL_MERCHANT_ID=
ZIBAL_MERCHANT_ID=
```

<div dir="rtl">

> کلید `IRAN_COMMERCE_SECRET` را پس از تنظیم تغییر ندهید؛ تغییر آن باعث غیرقابل‌رمزگشایی شدن توکن‌های ذخیره‌شده قبلی می‌شود.

---

## اتصال در فرانت‌اند (Storefront)

### ۱. هدایت کاربر به درگاه پرداخت

پس از ساخت سشن پرداخت از طریق مسیر استاندارد مدوسا (`POST /store/payment-collections/:id/payment-sessions`) برای `pp_zarinpal_zarinpal` یا `pp_zibal_zibal`، کاربر را به `session.data.payment_url` هدایت کنید:

</div>

```ts
const session = paymentCollection.payment_sessions?.find(
  (s) =>
    s.provider_id === "pp_zarinpal_zarinpal" ||
    s.provider_id === "pp_zibal_zibal"
)

const paymentUrl = session?.data?.payment_url as string | undefined

if (paymentUrl) {
  window.location.href = paymentUrl
}
```

<div dir="rtl">

### ۲. مدیریت صفحه بازگشت (Callback)

پلاگین پس از دریافت بازگشت بانک روی مسیر `/iran-commerce/payment/{zarinpal|zibal}/callback`، تراکنش را تایید و Capture کرده، سبد خرید را به سفارش تبدیل می‌کند و مرورگر را به آدرس بازگشت فرانت‌اند با پارامترهای زیر هدایت می‌کند:

</div>

```text
?payment_status=success|cancelled|failed|error
&gateway=zarinpal|zibal
&order_id=order_...
&reason=...
```

```ts
const params = new URLSearchParams(window.location.search)
const status = params.get("payment_status")
const orderId = params.get("order_id")
const reason = params.get("reason")

if (status === "success" && orderId) {
  window.location.href = `/order/confirmed/${orderId}`
} else if (status === "cancelled") {
  // کاربر در صفحه بانک انصراف داده است
} else if (status === "failed" || status === "error") {
  console.error("Payment failed:", reason)
}
```

<div dir="rtl">

کدهای امن `reason`: `missing_reference`، `session_not_found`، `user_cancelled`، `authorization_failed`، `capture_failed` و `verification_error`.

### نکات فنی

- **جلوگیری از سفارش تکراری (Idempotency):** در صورت فراخوانی مجدد کالبک برای سبدی که قبلاً تکمیل شده، بدون تراکنش یا سفارش تکراری، مستقیم `payment_status=success` و همان `order_id` برگردانده می‌شود.
- **زرین‌پال:** کدهای `100` و `101` پذیرفته می‌شوند. در حالت سندباکس، اگر مرچنت خالی یا غیر از ۳۶ کاراکتر باشد، خودکار از `00000000-0000-0000-0000-000000000000` استفاده می‌شود.
- **زیبال:** کدهای `100` و `201` پذیرفته می‌شوند، تطابق مبلغ بازگشتی با مبلغ سشن چک می‌شود (`amount_mismatch`) و در حالت سندباکس خودکار مرچنت `"zibal"` ارسال می‌شود.

---

## مسیرهای API ادمین

| متد | مسیر | توضیحات |
| --- | --- | --- |
| `GET` | `/admin/iran-commerce/settings` | دریافت تنظیمات ماسک‌شده درگاه‌ها و تنظیمات عمومی |
| `POST` | `/admin/iran-commerce/settings` | ذخیره تنظیمات (فیلد خالی توکن قبلی را حفظ می‌کند؛ `clear_merchant_id: true` آن را پاک می‌کند) |

---

## نقشه راه (Roadmap)

- [x] **فاز ۱:** درگاه‌های پرداخت زرین‌پال و زیبال، ماژول تنظیمات رمزنگاری‌شده و پنل ادمین دوزبانه.
- [ ] **فاز ۲:** پرووایدر حمل‌ونقل تاپین (پست پیشتاز و تیپاکس) و استعلام شهر/قیمت.
- [ ] **فاز ۳:** سرویس پیامک ملی‌پیامک (کد تایید OTP و پیامک وضعیت سفارش).

## لایسنس

MIT

</div>