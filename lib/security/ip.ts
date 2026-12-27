import net from "node:net"

/** 4 bytes for IPv4, 16 for IPv6, null for anything else. */
export function parseIp(value: string): Uint8Array | null {
  const text = value.trim().replace(/^\[|\]$/g, "").split("%")[0]
  if (net.isIPv4(text)) return Uint8Array.from(text.split(".").map(Number))
  if (!net.isIPv6(text)) return null

  // An IPv4 tail ("::ffff:127.0.0.1") is the same as two more groups.
  const plain = text.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_all, a, b, c, d) => `${group(a, b)}:${group(c, d)}`)
  const [head, tail] = plain.split("::")
  const left = head ? head.split(":") : []
  const right = tail ? tail.split(":") : []
  const zeros = plain.includes("::") ? Array<string>(8 - left.length - right.length).fill("0") : []
  return Uint8Array.from([...left, ...zeros, ...right].flatMap((part) => [parseInt(part, 16) >> 8, parseInt(part, 16) & 255]))
}

function group(high: string, low: string): string {
  return (Number(high) * 256 + Number(low)).toString(16)
}

type Range = [prefix: number[], bits: number]

function inRange(bytes: Uint8Array, [prefix, bits]: Range): boolean {
  for (let bit = 0; bit < bits; bit++) {
    const mask = 128 >> (bit % 8)
    const index = bit >> 3
    if ((bytes[index] & mask) !== ((prefix[index] ?? 0) & mask)) return false
  }
  return true
}

/** Everything IANA lists as not reachable from the public internet. */
const BLOCKED_V4: Range[] = [
  [[0], 8],
  [[10], 8],
  [[100, 64], 10], // carrier NAT
  [[127], 8],
  [[169, 254], 16], // link-local, cloud metadata
  [[172, 16], 12],
  [[192, 0, 0], 24],
  [[192, 0, 2], 24], // documentation
  [[192, 88, 99], 24], // 6to4 relays
  [[192, 168], 16],
  [[198, 18], 15], // benchmarks
  [[198, 51, 100], 24], // documentation
  [[203, 0, 113], 24], // documentation
  [[224], 3], // multicast and reserved
]

/**
 * Public IPv6 is only 2000::/3. That one rule already blocks loopback, unique-local, link-local, multicast,
 * and every form that hides an IPv4 address (mapped, compatible, NAT64). These are the exceptions inside it.
 */
const PUBLIC_V6: Range = [[0x20], 3]
const BLOCKED_V6: Range[] = [
  [[0x20, 0x01, 0x00], 23], // Teredo and other protocol assignments
  [[0x20, 0x01, 0x0d, 0xb8], 32], // documentation
  [[0x20, 0x02], 16], // 6to4
  [[0x3f, 0xff], 20], // documentation
]

export function isPublicIp(bytes: Uint8Array): boolean {
  if (bytes.length === 4) return !BLOCKED_V4.some((range) => inRange(bytes, range))
  return inRange(bytes, PUBLIC_V6) && !BLOCKED_V6.some((range) => inRange(bytes, range))
}
