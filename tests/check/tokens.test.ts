import { describe, expect, it } from "vitest"

import { extractNumbers, numberSupported } from "@/lib/check/tokens"

describe("extractNumbers", () => {
  it("reads separators, suffixes, decimals and percentages", () => {
    const numbers = extractNumbers("10,000+ nodes, 65% faster, 100k rows, from 4.2s")
    expect(numbers.map((n) => n.value)).toEqual([10000, 65, 100000, 4.2])
    expect(numbers.map((n) => n.percent)).toEqual([false, true, false, false])
  })

  it("ignores digits glued to letters", () => {
    expect(extractNumbers("Web3 and i18n support")).toEqual([])
  })

  it("requires a percentage to be supported by a percentage", () => {
    const [sentence] = extractNumbers("65% faster")
    expect(numberSupported(sentence, extractNumbers("65 teams"))).toBe(false)
    expect(numberSupported(sentence, extractNumbers("by 65%"))).toBe(true)
  })

  it("treats 100k and 100,000 as the same value", () => {
    const [sentence] = extractNumbers("100,000 rows")
    expect(numberSupported(sentence, extractNumbers("100k+ rows"))).toBe(true)
  })
})

describe("numbers in words, units and bounds", () => {
  const first = (text: string) => extractNumbers(text)[0]
  const supported = (sentence: string, fact: string) => numberSupported(first(sentence), extractNumbers(fact))

  it.each([
    ["twelve", 12],
    ["a dozen", 12],
    ["two dozen", 24],
    ["twenty-five", 25],
    ["one hundred and twenty", 120],
    ["fifty thousand", 50_000],
    ["1.4 million", 1_400_000],
  ])("reads %s", (text, value) => {
    expect(first(text).value).toBe(value)
  })

  it.each([
    ["420 ms", "0.42s"],
    ["doubled", "2x"],
    ["halved", "by 50%"],
    ["$2 million", "$2M"],
    ["3,000 GB", "3 TB"],
    ["over 100", "100+"],
    ["100", "100+"],
    ["minus 5%", "\u22125%"],
  ])("%s is the same as %s", (sentence, fact) => {
    expect(supported(sentence, fact)).toBe(true)
  })

  it.each([
    ["4.2ms", "4.2s"],
    ["$40", "40%"],
    ["100+", "100"],
    ["500", "up to 500"],
    ["40", "nearly 40"],
    ["12", "under-12"],
    ["5%", "-5%"],
    ["-5%", "5%"],
  ])("%s is not %s", (sentence, fact) => {
    expect(supported(sentence, fact)).toBe(false)
  })
})
