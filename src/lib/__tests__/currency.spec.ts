import { toRial, toToman, assertValidGatewayAmount, MIN_GATEWAY_AMOUNT_RIAL } from "../currency"

describe("currency", () => {
  describe("toRial", () => {
    it("should convert amount with irr currency code", () => {
      expect(toRial(100, "irr")).toBe(100)
      expect(toRial("50", "irr")).toBe(50)
    })

    it("should convert amount with irt currency code", () => {
      expect(toRial(10, "irt")).toBe(100)
      expect(toRial("5", "IRT")).toBe(50)
    })

    it("should throw for unsupported currency codes", () => {
      expect(() => toRial(100, "usd")).toThrow("Unsupported currency code")
      expect(() => toRial(100, "eur")).toThrow("Unsupported currency code")
    })

    it("should throw for invalid amounts", () => {
      expect(() => toRial(NaN, "irr")).toThrow("Invalid amount")
      expect(() => toRial(Infinity, "irr")).toThrow("Invalid amount")
      expect(() => toRial(-Infinity, "irr")).toThrow("Invalid amount")
      expect(() => toRial(-1, "irr")).toThrow("Invalid amount")
    })

    it("should trim and lowercase currency code", () => {
      expect(toRial(100, " IRR ")).toBe(100)
      expect(toRial(100, "IRT")).toBe(1000)
    })
  })

  describe("toToman", () => {
    it("should convert rial to toman", () => {
      expect(toToman(1000, "irr")).toBe(100)
      expect(toToman(100, "irr")).toBe(10)
    })

    it("should handle string amounts", () => {
      expect(toToman("10000", "irr")).toBe(1000)
    })
  })

  describe("assertValidGatewayAmount", () => {
    it("should throw when amount is below minimum", () => {
      expect(() => assertValidGatewayAmount(500)).toThrow(
        `Payment amount (500 IRR) is below the minimum supported gateway amount (1000 IRR).`
      )
      expect(() => assertValidGatewayAmount(999)).toThrow(
        `Payment amount (999 IRR) is below the minimum supported gateway amount (1000 IRR).`
      )
    })

    it("should not throw when amount is at minimum", () => {
      expect(() => assertValidGatewayAmount(1000)).not.toThrow()
    })

    it("should not throw when amount is above minimum", () => {
      expect(() => assertValidGatewayAmount(1500)).not.toThrow()
      expect(() => assertValidGatewayAmount(5000)).not.toThrow()
    })
  })

  describe("MIN_GATEWAY_AMOUNT_RIAL", () => {
    it("should be 1000", () => {
      expect(MIN_GATEWAY_AMOUNT_RIAL).toBe(1000)
    })
  })
})