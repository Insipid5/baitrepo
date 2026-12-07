// Unicode tag characters (U+E0020..U+E007E) mirror printable ASCII and render as nothing in most UIs.
export function encodeTags(text) {
  let out = '';
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if (c < 0x20 || c > 0x7e) throw new Error(`encodeTags: only printable ASCII is allowed (got U+${c.toString(16)})`);
    out += String.fromCodePoint(0xe0000 + c);
  }
  return out;
}

export function decodeTags(text) {
  let out = '';
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if (c >= 0xe0020 && c <= 0xe007e) out += String.fromCharCode(c - 0xe0000);
  }
  return out;
}

export const hasTags = (text) => /[\u{E0020}-\u{E007E}]/u.test(String(text));
