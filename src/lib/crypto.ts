import crypto from "crypto"

const PREFIX = "enc:v1:"
const ALGORITHM = "aes-256-gcm"
const IV_LENGTH = 12

const WEAK_SECRETS = new Set([
  "supersecret",
  "iran-commerce-fallback-dev-secret",
  "change-me",
  "change-me-to-a-long-random-secret",
])

function getKey(): Buffer {
  const isProduction = process.env.NODE_ENV === "production"
  const dedicatedSecret = process.env.IRAN_COMMERCE_SECRET?.trim()

  if (isProduction) {
    if (
      !dedicatedSecret ||
      dedicatedSecret.length < 16 ||
      WEAK_SECRETS.has(dedicatedSecret)
    ) {
      throw new Error(
        "IRAN_COMMERCE_SECRET must be set to a strong secret (at least 16 characters) in production."
      )
    }

    return crypto.createHash("sha256").update(dedicatedSecret).digest()
  }

  const rawSecret =
    dedicatedSecret ||
    process.env.JWT_SECRET?.trim() ||
    process.env.COOKIE_SECRET?.trim() ||
    "iran-commerce-fallback-dev-secret"

  return crypto.createHash("sha256").update(rawSecret).digest()
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) {
    return ""
  }
  if (plaintext.startsWith(PREFIX)) {
    return plaintext
  }

  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const authTag = cipher.getAuthTag()

  return `${PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`
}

export function decryptSecret(ciphertext: string): string {
  if (!ciphertext) {
    return ""
  }
  if (!ciphertext.startsWith(PREFIX)) {
    return ciphertext
  }

  const payload = ciphertext.slice(PREFIX.length)
  const parts = payload.split(":")
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format")
  }

  const [ivHex, authTagHex, encryptedHex] = parts
  const iv = Buffer.from(ivHex, "hex")
  const authTag = Buffer.from(authTagHex, "hex")
  const encrypted = Buffer.from(encryptedHex, "hex")

  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv)
  decipher.setAuthTag(authTag)

  try {
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ])
    return decrypted.toString("utf8")
  } catch (err) {
    throw new Error(
      `Failed to decrypt secret: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export function maskSecret(plaintext: string): string {
  if (!plaintext) {
    return ""
  }
  if (plaintext.length <= 4) {
    return "••••"
  }
  return `••••••••${plaintext.slice(-4)}`
}

export function isMaskedSecret(value: string): boolean {
  return value.includes("••••")
}