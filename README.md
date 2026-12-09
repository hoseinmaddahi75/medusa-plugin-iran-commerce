# medusa-plugin-iran-commerce

افزونه‌ی تجارت ایران برای **Medusa v2.16** — درگاه‌های پرداخت زرین‌پال و زیبال، با پنل تنظیمات فارسی در ادمین.

Iranian commerce plugin for Medusa v2.16: Zarinpal and Zibal payment providers with a Persian admin settings page.

---

## 1. Installation

```bash
npm install medusa-plugin-iran-commerce
```

> Tested with Medusa `2.16.x` and Node.js 20+.

---

## 2. Configure `medusa-config.ts`

Register the plugin **and** both payment providers:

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

Provider options are optional; runtime settings are read from the database and the admin page. Recommended environment variables:

```env
IRAN_COMMERCE_SECRET=change-me-to-a-long-random-secret
# Optional fallbacks:
ZARINPAL_MERCHANT_ID=
ZIBAL_MERCHANT_ID=
MEDUSA_BACKEND_URL=https://api.yourshop.ir
FRONTEND_URL=https://yourshop.ir
```

`IRAN_COMMERCE_SECRET` encrypts stored merchant tokens (AES-256-GCM). Set it once and keep it stable; changing it makes previously stored tokens undecryptable.

---

## 3. Run migrations

```bash
npx medusa db:migrate
```

This creates the `iran_commerce_setting` table used by the settings module.

---

## 4. Enable the providers

In **Medusa Admin → Settings → Regions**, open the region used by your storefront and enable:

- `pp_zarinpal_zarinpal`
- `pp_zibal_zibal`

Save the region before continuing.

---

## 5. Enter merchant tokens

In **Medusa Admin → Settings → تجارت ایران**:

1. Open the **درگاه‌های پرداخت** tab.
2. For each gateway, toggle **فعال‌سازی**, choose **حالت آزمایشی** if needed, and paste the merchant token / merchant ID.
3. Fill the optional **تنظیمات عمومی پرداخت** fields (store name, backend URL, frontend callback URL).
4. Click **ذخیره تنظیمات**.

Tokens are encrypted at rest and never returned in plain text. The masked value (for example `••••••••1234`) is shown only as a hint. Leaving the token field empty preserves the currently stored token; to remove it, use the API with `clear_merchant_id: true`.

---

## 6. Storefront contract

### Redirect the customer to the gateway

The provider returns a ready-to-use `payment_url` in the payment session `data`:

```ts
const paymentSession = cart.payment_collection?.payment_sessions?.find(
  (session) => session.provider_id === "pp_zarinpal_zarinpal"
  // or "pp_zibal_zibal"
)

const paymentUrl = paymentSession?.data?.payment_url as string | undefined

if (paymentUrl) {
  window.location.href = paymentUrl
}
```

Amounts are converted automatically: `irr` is used as-is, `irt` (Toman) is multiplied by 10 before being sent to the gateway.

### Handle the callback

Both gateways redirect back to your storefront (the configured frontend callback URL) with these query parameters:

```
?payment_status=success|cancelled|failed|error
&gateway=zarinpal|zibal
&order_id=order_...
&reason=...
```

`order_id` is present on successful completions. `reason` is present on failures and is always a safe machine-readable code (for example `missing_reference`, `session_not_found`, `user_cancelled`, `authorization_failed`, `capture_failed`, `verification_error`) — never a raw stack trace or database error.

```ts
const params = new URLSearchParams(window.location.search)

const paymentStatus = params.get("payment_status") as
  | "success"
  | "cancelled"
  | "failed"
  | "error"
  | null
const gateway = params.get("gateway")
const orderId = params.get("order_id")
const reason = params.get("reason")

switch (paymentStatus) {
  case "success":
    // Payment verified and the cart was completed.
    // Redirect to the order confirmation page:
    window.location.href = orderId
      ? `/order/confirmed/${orderId}`
      : "/account/orders"
    break

  case "cancelled":
    // Customer cancelled at the gateway.
    window.location.href = "/checkout"
    break

  case "failed":
  case "error":
  default:
    // Show a retry message. `reason` is safe to display/log.
    console.error("Payment verification failed:", reason)
    window.location.href = `/checkout?payment_error=${reason ?? "unknown"}`
    break
}
```

### Behavior notes

- Verification is idempotent: if an order already exists for the cart, the callback returns success instead of charging/completing twice.
- Zarinpal verification accepts result codes `100` and `101`; Zibal accepts `100` and `201`.
- Zibal verification rejects the payment if the amount returned by the gateway does not match the stored session amount (`amount_mismatch`).
- In Zibal sandbox mode the merchant is always `zibal`.

---

## Admin API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/admin/iran-commerce/settings` | Masked settings for both gateways and general payment config |
| `POST` | `/admin/iran-commerce/settings` | Update settings; preserves or clears stored merchant tokens |

Both routes are admin-authenticated.

---

## Roadmap

- **Phase 2:** Tapin shipping (Tipax/Post) provider and settings.
- **Phase 3:** Melipayamak OTP and order SMS patterns.

## License

MIT
