export const FOUNDER_CONTACT_EMAIL = "founders@lyra.host";
export const SECURITY_CONTACT_EMAIL = "security@lyra.host";
export const LEGAL_EFFECTIVE_DATE = "December 16, 2026";

/**
 * Formats the DBA / legal entity trade-name disclosure shown verbatim
 * in both MarketingFooter and /about.
 */
export function formatDbaDisclosure(companyLegalName: string | null): string {
  const trimmed = companyLegalName?.trim();
  if (trimmed) {
    return `Lyra (lyra.host) is a trade name of ${trimmed}.`;
  }
  return "Lyra (lyra.host) is an independent commercial interactive anime and visual creative hosting SaaS.";
}
