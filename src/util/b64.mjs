export const encodeB64 = (text) => Buffer.from(String(text), 'utf8').toString('base64');
export const decodeB64 = (b64) => Buffer.from(String(b64).trim(), 'base64').toString('utf8');
