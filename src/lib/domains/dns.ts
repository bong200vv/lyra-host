import { getHostBaseDomain } from "@/lib/env";

export interface DnsInstructionRecord {
  type: "CNAME" | "TXT" | "CAA";
  host: string;
  name: string;
  value: string;
  ttl: number;
  required: boolean;
  purpose: string;
}

export interface CustomDomainDnsInstructions {
  hostname: string;
  cnameTarget: string;
  txtHost: string;
  txtValue: string;
  caaRecommended: string;
  records: DnsInstructionRecord[];
}

export function buildDnsInstructions(
  hostname: string,
  verificationToken: string,
  baseDomain?: string,
): CustomDomainDnsInstructions {
  const normalizedHost = hostname.trim().toLowerCase().replace(/\.+$/, "");
  const base = (baseDomain ?? getHostBaseDomain())
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "");

  const cnameTarget = `cname.${base}`;
  const txtHost = `_lyra-verify.${normalizedHost}`;
  const txtValue = `lyra-verify=${verificationToken}`;
  const caaRecommended = '0 issue "letsencrypt.org"';

  const records: DnsInstructionRecord[] = [
    {
      type: "CNAME",
      host: normalizedHost,
      name: normalizedHost,
      value: cnameTarget,
      ttl: 300,
      required: true,
      purpose: "Routes traffic for your custom domain to Lyra edge.",
    },
    {
      type: "TXT",
      host: txtHost,
      name: txtHost,
      value: txtValue,
      ttl: 300,
      required: true,
      purpose:
        "Proves domain ownership before enabling custom routing and TLS.",
    },
    {
      type: "CAA",
      host: normalizedHost,
      name: normalizedHost,
      value: caaRecommended,
      ttl: 3600,
      required: false,
      purpose:
        "Optional certificate authority authorization for automated TLS issuance.",
    },
  ];

  return {
    hostname: normalizedHost,
    cnameTarget,
    txtHost,
    txtValue,
    caaRecommended,
    records,
  };
}
