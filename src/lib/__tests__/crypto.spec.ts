import {
  decryptSecret,
  encryptSecret,
  isMaskedSecret,
  maskSecret,
} from "../crypto"

describe("crypto", () => {
  const originalEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  describe("encryptSecret", () => {
    it("should encrypt a plaintext string", () => {
      const encrypted = encryptSecret("my-secret-value")
      expect(encrypted).toMatch(/^enc:v1:/)
      expect(encrypted).toMatch(/:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/)
    })

    it("should return empty string for null/undefined input", () => {
      expect(encryptSecret("")).toBe("")
      expect(encryptSecret(undefined as unknown as string)).toBe("")
      expect(encryptSecret(null as unknown as string)).toBe("")
    })

    it("should return the same value if already prefixed with 'enc:v1:'", () => {
      const alreadyEncrypted = "enc:v1:abc123:def456:ghi789"
      const result = encryptSecret(alreadyEncrypted)
      expect(result).toBe(alreadyEncrypted)
    })

    it("should throw in production when IRAN_COMMERCE_SECRET is missing or weak", () => {
      process.env.NODE_ENV = "production"
      delete process.env.IRAN_COMMERCE_SECRET

      expect(() => encryptSecret("merchant-token")).toThrow(
        "IRAN_COMMERCE_SECRET must be set to a strong secret"
      )

      process.env.IRAN_COMMERCE_SECRET = "short"
      expect(() => encryptSecret("merchant-token")).toThrow(
        "IRAN_COMMERCE_SECRET must be set to a strong secret"
      )

      process.env.IRAN_COMMERCE_SECRET = "supersecret"
      expect(() => encryptSecret("merchant-token")).toThrow(
        "IRAN_COMMERCE_SECRET must be set to a strong secret"
      )
    })

    it("should encrypt and decrypt in production when IRAN_COMMERCE_SECRET is strong", () => {
      process.env.NODE_ENV = "production"
      process.env.IRAN_COMMERCE_SECRET = "a-very-strong-production-secret-key-2026"

      const encrypted = encryptSecret("prod-merchant-token")
      expect(decryptSecret(encrypted)).toBe("prod-merchant-token")
    })
  })

  describe("decryptSecret", () => {
    it("should decrypt an encrypted string roundtrip", () => {
      const original = "my-secret-value"
      const encrypted = encryptSecret(original)
      const decrypted = decryptSecret(encrypted)
      expect(decrypted).toBe(original)
    })

    it("should return empty string for null/undefined input", () => {
      expect(decryptSecret("")).toBe("")
      expect(decryptSecret(undefined as unknown as string)).toBe("")
      expect(decryptSecret(null as unknown as string)).toBe("")
    })

    it("should return plain text as-is if not prefixed with 'enc:v1:'", () => {
      const plain = "just-a-plain-string"
      expect(decryptSecret(plain)).toBe(plain)
      expect(decryptSecret("invalid-format")).toBe("invalid-format")
    })

    it("should throw on invalid encrypted format", () => {
      expect(() => decryptSecret("enc:v1:bad")).toThrow()
      expect(() => decryptSecret("enc:v1:only:two")).toThrow()
    })
  })

  describe("maskSecret", () => {
    it("should return empty string for empty input", () => {
      expect(maskSecret("")).toBe("")
    })

    it("should return '••••' for short strings (length <= 4)", () => {
      expect(maskSecret("ab")).toBe("••••")
      expect(maskSecret("abc")).toBe("••••")
      expect(maskSecret("abcd")).toBe("••••")
    })

    it("should mask all but last 4 characters for long strings", () => {
      expect(maskSecret("12345678")).toBe("••••••••5678")
      expect(maskSecret("token-1234")).toBe("••••••••1234")
      expect(maskSecret("very-long-token-value")).toBe("••••••••alue")
    })
  })

  describe("isMaskedSecret", () => {
    it("should return true for masked values", () => {
      expect(isMaskedSecret("•••••••8")).toBe(true)
      expect(isMaskedSecret("••••")).toBe(true)
    })

    it("should return false for non-masked values", () => {
      expect(isMaskedSecret("plain-text")).toBe(false)
      expect(isMaskedSecret("")).toBe(false)
    })
  })
})