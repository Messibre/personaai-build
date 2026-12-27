/** Facts often have no full stop. Two of them in one paragraph need one, or they read as one broken sentence. */
export function paragraph(texts: readonly string[]): string {
  const said = texts.map((text) => text.trim()).filter(Boolean)
  if (said.length < 2) return said.join("")
  return said.map((text) => (/[.!?…:;]["”’)]?$/.test(text) ? text : `${text}.`)).join(" ")
}
