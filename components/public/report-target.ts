/** People paste an address with extra parts. The report needs only the site, or the page id as it is. */
export function reportTarget(value: string): string {
  const trimmed = value.trim()
  if (/^https?:\/\//i.test(trimmed) && URL.canParse(trimmed)) return `https://${new URL(trimmed).host}`
  return trimmed.split("/")[0]
}
