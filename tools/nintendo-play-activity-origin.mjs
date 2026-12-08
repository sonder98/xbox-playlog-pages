export function isAllowedNintendoProbeOrigin(origin, fetchSite) {
  if (typeof origin !== "string" || fetchSite !== "same-origin") return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.origin === origin;
  } catch {
    return false;
  }
}
