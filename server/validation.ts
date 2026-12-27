export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,32}$/.test(code)) return null;
  return code;
}

export function normalizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 24 || /[\p{Cc}\p{Cs}]/u.test(name)) return null;
  return name;
}

export function normalizeSharedLink(kind: "bitchord" | "maps", value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (kind === "bitchord") {
      const allowedHost = host === "party.intercom.gravbox.art" || host === "bitchord.kushagrasingh.in";
      if (!allowedHost || !/^\/invite\/[A-Z0-9]{6}\/?$/i.test(url.pathname)) return null;
    } else {
      const isShortLink = host === "maps.app.goo.gl" && url.pathname.length > 1;
      const isGoogleMaps = (host === "www.google.com" || host === "maps.google.com") && url.pathname.startsWith("/maps");
      if (!isShortLink && !isGoogleMaps) return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}
