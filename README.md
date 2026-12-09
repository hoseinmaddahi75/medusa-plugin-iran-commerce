# medusa-plugin-iran-commerce

**English** | **[فارسی (راهنمای فارسی)](#persian)**

Iranian e-commerce plugin for **Medusa v2.16+** featuring **Zarinpal (v4)** and **Zibal (v1)** payment gateways, encrypted runtime settings, automatic `IRR`/`IRT` conversion, and a built-in Admin settings page (English by default; automatically switches to Persian/RTL when Medusa Admin is in Persian).

افزونه تجارت الکترونیک ایران برای **Medusa v2.16+** شامل درگاه‌های پرداخت **زرین‌پال (v4)** و **زیبال (v1)**، ذخیره رمزنگاری‌شده توکن‌ها، تبدیل خودکار ریال و تومان و صفحه تنظیمات داخلی ادمین (پیش‌فرض انگلیسی و سوییچ خودکار به فارسی و راست‌چین با زبان پنل مدوسا).

---

<a id="english"></a>

## Features

- **Zarinpal (v4) & Zibal (v1):** Full Sandbox and Production support.
- **Zero-Restart Admin Settings:** Enable/disable gateways, toggle sandbox mode, and update merchant tokens directly from **Settings → Iran Commerce**.
- **Auto i18n (EN / FA):** English (`LTR`) by default; switches automatically to Persian (`RTL`) when Medusa Admin is set to Persian.
- **Encrypted Credentials:** Merchant tokens are encrypted at rest with `AES-256-GCM`, returned masked in Admin API responses, and audit-logged on update.
- **Automatic Currency Conversion:** Supports both `irr` (Rial) and `irt` (Toman × 10), enforcing the 1,000 IRR minimum gateway amount.
- **Cart-Sync & Amount Protection:** Automatically creates a new gateway transaction when cart totals change and re-verifies the session amount before gateway authorization.
- **Locked & Idempotent Callbacks:** Dedicated bank callback routes outside `/store` and `/admin` protected by Medusa's locking module to prevent duplicate orders or race conditions.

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

This creates the `iran_commerce_setting` table used to store encrypted settings.

### 4. Enable & Configure in Medusa Admin

1. Go to **Settings → Regions**, open your storefront region, and enable `pp_zarinpal_zarinpal` and/or `pp_zibal_zibal`.
2. Go to **Settings → Iran Commerce**, enable your gateway(s), enter your merchant token (or turn on **Sandbox mode** for testing), set your frontend return URL, and save.

---

## Environment Variables

- **Development (`NODE_ENV !== "production"`):** No extra `.env` variables are required. The plugin automatically reuses Medusa's `DATABASE_URL`, `MEDUSA_BACKEND_URL`, and `JWT_SECRET` / `COOKIE_SECRET`.
- **Production (`NODE_ENV=production`):** You **must** set `IRAN_COMMERCE_SECRET` to a strong random secret (at least 16 characters). Encrypting or decrypting stored credentials throws an error in production if this key is missing or weak.

```env
# Required in production (at least 16 characters, keep constant once set):
IRAN_COMMERCE_SECRET=replace-with-a-strong-random-32-char-secret

# Optional fallbacks (overridden by values saved in Admin UI):
MEDUSA_BACKEND_URL=[https://api.yourshop.ir](https://api.yourshop.ir)
FRONTEND_URL=[https://yourshop.ir](https://yourshop.ir)
ZARINPAL_MERCHANT_ID=
ZIBAL_MERCHANT_ID=
```

> **Important:** Keep `IRAN_COMMERCE_SECRET` constant once set. Changing it makes previously encrypted merchant tokens in the database unreadable until re-entered in Admin.

---

## Storefront Integration

### 1. Redirect Customer to the Gateway

Create a payment session through Medusa's standard Store API (`POST /store/payment-collections/:id/payment-sessions`) using `pp_zarinpal_zarinpal` or `pp_zibal_zibal`, then redirect the customer to `session.data.payment_url`:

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

Bank callbacks are handled automatically on `/iran-commerce/payment/zarinpal/callback` and `/iran-commerce/payment/zibal/callback`. After verification, the plugin redirects the browser to your configured frontend return URL with:

```text
?payment_status=success|cancelled|failed|session_not_found|error
&gateway=zarinpal|zibal
&order_id=order_...
&reason=...
```

```ts
const params = new URLSearchParams(window.location.search)

const status = params.get("payment_status") as
  | "success"
  | "cancelled"
  | "failed"
  | "session_not_found"
  | "error"
  | null
const gateway = params.get("gateway")
const orderId = params.get("order_id")
const reason = params.get("reason")

switch (status) {
  case "success":
    window.location.href = orderId
      ? `/order/confirmed/${orderId}`
      : "/account/orders"
    break

  case "cancelled":
    // Customer cancelled on the bank page
    window.location.href = "/checkout"
    break

  case "session_not_found":
  case "failed":
  case "error":
    console.error("Payment failed:", { gateway, status, reason })
    window.location.href = `/checkout?payment_error=${reason ?? status}`
    break
}
```

`reason` is always a safe machine-readable code (never a raw stack trace or database error):

- `missing_reference`
- `session_not_found`
- `user_cancelled`
- `amount_mismatch`
- `authorization_failed`
- `order_creation_failed`
- `verification_error`

### Gateway & Workflow Behavior

- **Idempotency & Concurrency:** Callbacks acquire a per-reference lock via Medusa's `Modules.LOCKING` and check whether an order already exists for the cart. Concurrent or repeat callbacks return `payment_status=success` with the existing `order_id`.
- **Cart Updates & Amount Check:** If the cart amount changes after a session is created, `updatePayment` automatically initiates a new gateway transaction. Before verifying a callback, the workflow also compares the current session amount (in IRR) against `gateway_amount` and rejects mismatches with `reason=amount_mismatch`.
- **Order Completion & Reconciliation:** The workflow authorizes with the gateway, completes the cart, and then captures the payment. If cart completion fails after bank authorization (for example, due to out-of-stock inventory), capture is skipped, a `CRITICAL` log with `payment_id`, `reference`, and `cart_id` is emitted for manual reconciliation, and the user is redirected with `payment_status=error&reason=order_creation_failed`.
- **Manual Refunds Only:** Neither Zarinpal nor Zibal supports automatic API refunds. Calling `refundPayment` throws a `NOT_ALLOWED` error; process refunds manually through the gateway's dashboard.
- **Zarinpal:** Accepts verify codes `100` and `101`. Normalizes Iranian mobile numbers (`+98`, `0098`, Persian digits → `09xxxxxxxxx`) and omits invalid numbers from `metadata.mobile`. In sandbox mode, an empty or non-36-char merchant ID automatically falls back to `00000000-0000-0000-0000-000000000000`.
- **Zibal:** Accepts verify codes `100` and `201`, validates the returned amount against `gateway_amount`, and automatically uses `"zibal"` as the merchant in sandbox mode.

---

## Admin API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/admin/iran-commerce/settings` | Returns masked gateway settings and general payment configuration |
| `POST` | `/admin/iran-commerce/settings` | Updates settings (validates `http://`/`https://` URLs; empty token preserves saved value; `clear_merchant_id: true` clears it; logs admin `actor_id`) |

Both endpoints require Medusa Admin authentication.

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

افزونه تجارت الکترونیک ایران برای **Medusa v2.16+** با پشتیبانی از درگاه‌های پرداخت **زرین‌پال (نسخه ۴)** و **زیبال (نسخه ۱)**، ذخیره رمزنگاری‌شده توکن‌ها، تبدیل خودکار ریال و تومان و صفحه تنظیمات داخلی ادمین (پیش‌فرض انگلیسی و سوییچ خودکار به فارسی و راست‌چین هنگام فارسی بودن پنل مدوسا).

## امکانات

- **درگاه‌های زرین‌پال (v4) و زیبال (v1):** پشتیبانی کامل از حالت آزمایشی (Sandbox) و عملیاتی (Production).
- **تنظیمات داینامیک در ادمین:** مدیریت فعال‌سازی، سندباکس، مرچنت کد و آدرس بازگشت از مسیر **Settings ← Iran Commerce** بدون نیاز به ری‌استارت سرور.
- **دوزبانه خودکار (انگلیسی / فارسی):** در پنل انگلیسی به صورت `LTR` و در پنل فارسی به‌طور خودکار فارسی و `RTL` نمایش داده می‌شود.
- **ذخیره‌سازی امن توکن‌ها:** رمزنگاری مرچنت کدها با `AES-256-GCM`، نمایش ماسک‌شده در پاسخ‌های API و ثبت لاگ ممیزی هنگام تغییر تنظیمات.
- **تبدیل خودکار ارز:** پشتیبانی از `irr` (ریال) و `irt` (تومان × ۱۰) همراه با کنترل حداقل مبلغ ۱٬۰۰۰ ریال.
- **همگام‌سازی مبلغ سبد و کنترل تطابق:** در صورت تغییر مبلغ سبد، تراکنش جدید ساخته می‌شود و پیش از تایید بانک نیز تطابق مبلغ مجدداً بررسی می‌گردد.
- **کالبک قفل‌شده و Idempotent:** مسیرهای اختصاصی بازگشت بانک خارج از `/store` و `/admin` با قفل همزمانی (`Modules.LOCKING`) برای جلوگیری از ثبت سفارش تکراری.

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

این دستور جدول `iran_commerce_setting` را برای ذخیره تنظیمات رمزنگاری‌شده ایجاد می‌کند.

### ۴. فعال‌سازی و پیکربندی در پنل ادمین

1. به **Settings ← Regions** بروید، ریجن فروشگاه را باز کنید و `pp_zarinpal_zarinpal` و/یا `pp_zibal_zibal` را فعال و ذخیره کنید.
2. به **Settings ← Iran Commerce** بروید، درگاه مورد نظر را روشن کنید، مرچنت کد را وارد نمایید (یا برای تست، **حالت آزمایشی / Sandbox** را فعال کنید)، آدرس بازگشت فرانت‌اند را تنظیم کرده و ذخیره کنید.

---

## متغیرهای محیطی (`.env`)

- **محیط توسعه (`NODE_ENV !== "production"`):** نیازی به تعریف متغیر جدید نیست؛ پلاگین به‌صورت خودکار از `DATABASE_URL`، `MEDUSA_BACKEND_URL` و `JWT_SECRET` / `COOKIE_SECRET` خود مدوسا استفاده می‌کند.
- **محیط عملیاتی (`NODE_ENV=production`):** تعریف `IRAN_COMMERCE_SECRET` با یک کلید تصادفی قوی (حداقل ۱۶ کاراکتر) **الزامی** است؛ در غیر این صورت عملیات رمزنگاری/رمزگشایی با خطا متوقف می‌شود.

</div>

```env
# الزامی در محیط پروداکشن (حداقل ۱۶ کاراکتر؛ پس از تنظیم تغییر ندهید):
IRAN_COMMERCE_SECRET=replace-with-a-strong-random-32-char-secret

# مقادیر جایگزین اختیاری (در صورت تنظیم در پنل ادمین، مقدار پنل اولویت دارد):
MEDUSA_BACKEND_URL=[https://api.yourshop.ir](https://api.yourshop.ir)
FRONTEND_URL=[https://yourshop.ir](https://yourshop.ir)
ZARINPAL_MERCHANT_ID=
ZIBAL_MERCHANT_ID=
```

<div dir="rtl">

> **نکته مهم:** کلید `IRAN_COMMERCE_SECRET` را پس از تنظیم ثابت نگه دارید؛ تغییر آن باعث غیرقابل‌رمزگشایی شدن مرچنت کدهای ذخیره‌شده قبلی می‌شود (تا زمانی که دوباره در پنل ادمین ذخیره شوند).

---

## اتصال در فرانت‌اند (Storefront)

### ۱. هدایت کاربر به درگاه پرداخت

پس از ساخت سشن پرداخت از طریق API استاندارد مدوسا (`POST /store/payment-collections/:id/payment-sessions`) برای `pp_zarinpal_zarinpal` یا `pp_zibal_zibal`، مرورگر کاربر را به `session.data.payment_url` هدایت کنید:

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

بازگشت بانک به‌صورت خودکار روی مسیرهای `/iran-commerce/payment/zarinpal/callback` و `/iran-commerce/payment/zibal/callback` پردازش می‌شود و سپس کاربر به آدرس بازگشت فرانت‌اند با پارامترهای زیر هدایت می‌گردد:

</div>

```text
?payment_status=success|cancelled|failed|session_not_found|error
&gateway=zarinpal|zibal
&order_id=order_...
&reason=...
```

```ts
const params = new URLSearchParams(window.location.search)

const status = params.get("payment_status") as
  | "success"
  | "cancelled"
  | "failed"
  | "session_not_found"
  | "error"
  | null
const gateway = params.get("gateway")
const orderId = params.get("order_id")
const reason = params.get("reason")

switch (status) {
  case "success":
    window.location.href = orderId
      ? `/order/confirmed/${orderId}` : "/account/orders" break  case "cancelled": // کاربر در صفحه بانک انصراف داده است window.location.href = "/checkout" break  case "session_not_found": case "failed": case "error": console.error("Payment failed:", { gateway, status, reason }) window.location.href = `/checkout?payment_error=${reason ?? status}`
    break
}
```

<div dir="rtl">

مقدار `reason` همواره یکی از ۷ کد امن و استاندارد زیر است (و هرگز اطلاعات حساس سرور یا Stack Trace نمایش داده نمی‌شود):

- `missing_reference`
- `session_not_found`
- `user_cancelled`
- `amount_mismatch`
- `authorization_failed`
- `order_creation_failed`
- `verification_error`

### نکات فنی درگاه‌ها و ورک‌فلو

- **جلوگیری از سفارش تکراری و همزمانی:** کالبک با استفاده از `Modules.LOCKING` روی شناسه تراکنش قفل می‌گیرد و وجود سفارش قبلی برای سبد خرید را بررسی می‌کند؛ درخواست‌های تکراری یا همزمان بدون خطا همان `payment_status=success` و `order_id` قبلی را برمی‌گردانند.
- **تغییر مبلغ سبد و کنترل مغایرت:** در صورت تغییر مبلغ سبد پس از ساخت سشن، `updatePayment` به‌طور خودکار تراکنش جدید در درگاه ایجاد می‌کند. پیش از تایید بانک در کالبک نیز مبلغ فعلی سبد (به ریال) با `gateway_amount` مقایسه شده و در صورت مغایرت با `reason=amount_mismatch` متوقف می‌شود.
- **ثبت سفارش و گزارش مغایرت:** پس از تایید بانک، ابتدا سفارش ثبت و سپس پرداخت Capture می‌شود. اگر پس از تایید بانک، تکمیل سبد خرید به خطا بخورد (مثلاً اتمام موجودی)، Capture انجام نمی‌شود، یک لاگ `CRITICAL` شامل `payment_id`، `reference` و `cart_id` برای پیگیری دستی ثبت شده و کاربر با `payment_status=error&reason=order_creation_failed` هدایت می‌شود.
- **استرداد دستی (Refund):** زرین‌پال و زیبال استرداد خودکار از طریق API ندارند؛ فراخوانی `refundPayment` خطای صریح `NOT_ALLOWED` برمی‌گرداند و استرداد وجه باید به‌صورت دستی از پنل درگاه انجام شود.
- **زرین‌پال:** کدهای تایید `100` و `101` پذیرفته می‌شوند. شماره موبایل مشتری (`+98`، `0098` و ارقام فارسی) به فرمت `09xxxxxxxxx` نرمال‌سازی می‌شود و شماره‌های نامعتبر ارسال نمی‌شوند. در حالت سندباکس، مرچنت خالی یا غیر از ۳۶ کاراکتر خودکار از `00000000-0000-0000-0000-000000000000` استفاده می‌کند.
- **زیبال:** کدهای `100` و `201` پذیرفته می‌شوند، تطابق مبلغ بازگشتی با `gateway_amount` بررسی می‌شود و در حالت سندباکس به‌صورت خودکار مرچنت `"zibal"` ارسال می‌گردد.

---

## مسیرهای API ادمین

| متد | مسیر | توضیحات |
| --- | --- | --- |
| `GET` | `/admin/iran-commerce/settings` | دریافت تنظیمات ماسک‌شده درگاه‌ها و تنظیمات عمومی |
| `POST` | `/admin/iran-commerce/settings` | بروزرسانی تنظیمات (اعتبارسنجی `http://`/`https://`، حفظ توکن در فیلد خالی، پاک کردن با `clear_merchant_id: true` و ثبت `actor_id` در لاگ) |

هر دو مسیر نیازمند احراز هویت ادمین هستند.

---

## نقشه راه (Roadmap)

- [x] **فاز ۱:** درگاه‌های پرداخت زرین‌پال و زیبال، ماژول تنظیمات رمزنگاری‌شده و پنل ادمین دوزبانه.
- [ ] **فاز ۲:** پرووایدر حمل‌ونقل تاپین (پست پیشتاز و تیپاکس) و استعلام شهر/قیمت.
- [ ] **فاز ۳:** سرویس پیامک ملی‌پیامک (کد تایید OTP و پیامک وضعیت سفارش).

## لایسنس

MIT

</div>