import { getGatewayBaseUrl } from "@/services/api/tokenManager";

const isPrivateOrLocalHostname = (hostname: string): boolean => {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "minio") {
    return true;
  }
  // Single-label Docker container hostname (e.g. "minio", "utility-service")
  if (!host.includes(".")) return true;

  const parts = host.split(".");
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return true;
    }
  }
  return false;
};

/**
 * Normalize an uploaded asset URL so internal Docker/local MinIO endpoints or
 * HTTP port-9000 URLs automatically resolve through the public HTTPS API Gateway
 * asset proxy (`/api/utilities/upload/assets/{bucket}/{file}`).
 */
export const resolveAssetUrl = (rawUrl?: string | null): string => {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return "";

  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }

  const gatewayBase = getGatewayBaseUrl().replace(/\/+$/, "");

  if (trimmed.startsWith("/utilities/upload/assets/")) {
    return `${gatewayBase}${trimmed}`;
  }
  if (trimmed.startsWith("/api/utilities/upload/assets/")) {
    return `${gatewayBase}${trimmed.slice(4)}`;
  }

  try {
    const parsed = new URL(trimmed);
    const proxyIdx = parsed.pathname.indexOf("/utilities/upload/assets/");
    if (proxyIdx !== -1) {
      return `${gatewayBase}${parsed.pathname.slice(proxyIdx)}`;
    }

    const pageIsHttps =
      typeof window !== "undefined" && window.location.protocol === "https:";
    const isDirectMinioPort = parsed.port === "9000";
    const isLegacyAssetBucket = parsed.pathname.startsWith("/inventoryassets/");
    const shouldProxy =
      isPrivateOrLocalHostname(parsed.hostname) ||
      isDirectMinioPort ||
      (pageIsHttps && parsed.protocol === "http:" && isLegacyAssetBucket);

    if (shouldProxy) {
      const cleanPath = parsed.pathname.replace(/^\/+/, "");
      if (cleanPath) {
        return `${gatewayBase}/utilities/upload/assets/${cleanPath}`;
      }
    }
  } catch {
    // Non-URL relative paths fall through unchanged
  }

  return trimmed;
};

export const resolveAssetUrlList = (urls?: unknown): string[] => {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => (typeof u === "string" ? resolveAssetUrl(u) : ""))
    .filter(Boolean);
};
