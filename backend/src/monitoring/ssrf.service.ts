import { BadRequestException, Injectable } from '@nestjs/common';
import * as dns from 'node:dns';
import * as net from 'node:net';

export interface ValidatedUrlResult {
  normalizedUrl: string;
  parsedUrl: URL;
  resolvedAddress: string;
  family: 4 | 6;
}

const DNS_LOOKUP_TIMEOUT_MS = 4_000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
];

/**
 * Protects WebWatch against Server-Side Request Forgery (SSRF).
 * Validates URL protocols, rejects local/private/reserved IPs (IPv4 & IPv6),
 * resolves DNS with a bounded timeout, and returns a pinned IP address to defend
 * against DNS rebinding attacks.
 */
@Injectable()
export class SsrfService {
  /**
   * Validates URL syntax, protocol, hostname, DNS resolution, and all resolved IP addresses.
   * Throws BadRequestException when the URL is invalid or unsafe.
   */
  async validateAndResolve(rawUrl: string): Promise<ValidatedUrlResult> {
    const trimmed = (rawUrl || '').trim();
    if (!trimmed) {
      throw new BadRequestException('Target URL is required');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmed);
    } catch {
      throw new BadRequestException('Please provide a valid HTTP or HTTPS URL');
    }

    // 1. Only allow HTTP and HTTPS protocols
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new BadRequestException('Only HTTP and HTTPS URLs are allowed');
    }

    // 2. Reject embedded credentials in URLs (e.g. http://user:pass@host)
    if (parsedUrl.username || parsedUrl.password) {
      throw new BadRequestException('URLs with embedded credentials are not allowed');
    }

    // Remove all trailing dots and brackets around IPv6 literals
    const rawHost = parsedUrl.hostname.toLowerCase().replace(/\.+$/, '');
    const cleanHost =
      rawHost.startsWith('[') && rawHost.endsWith(']')
        ? rawHost.slice(1, -1)
        : rawHost;

    if (!cleanHost) {
      throw new BadRequestException('URL must include a valid hostname');
    }

    // 3. Block localhost and internal-only domain suffixes
    if (
      BLOCKED_HOSTNAMES.has(cleanHost) ||
      BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => cleanHost.endsWith(suffix))
    ) {
      throw new BadRequestException(
        'Monitoring localhost or internal hostnames is not allowed',
      );
    }

    // 4. If hostname is a direct IP literal, validate it immediately
    const ipVersion = net.isIP(cleanHost);
    if (ipVersion === 4 || ipVersion === 6) {
      if (this.isBlockedIp(cleanHost)) {
        throw new BadRequestException(
          'Monitoring private, loopback, link-local, or reserved IP addresses is not allowed',
        );
      }

      return {
        normalizedUrl: parsedUrl.href,
        parsedUrl,
        resolvedAddress: cleanHost,
        family: ipVersion,
      };
    }

    // 5. Resolve DNS with a bounded timeout and verify EVERY returned IP is public
    let records: dns.LookupAddress[];
    try {
      records = await this.lookupWithTimeout(cleanHost, DNS_LOOKUP_TIMEOUT_MS);
    } catch {
      throw new BadRequestException(
        `Could not resolve hostname "${cleanHost}"`,
      );
    }

    if (!records || records.length === 0) {
      throw new BadRequestException(
        `No DNS records found for hostname "${cleanHost}"`,
      );
    }

    for (const record of records) {
      if (this.isBlockedIp(record.address)) {
        throw new BadRequestException(
          'Target hostname resolves to a private, loopback, link-local, or reserved IP address',
        );
      }
    }

    // Prefer IPv4 when available for broader compatibility, otherwise IPv6
    const preferred = records.find((r) => r.family === 4) || records[0];

    return {
      normalizedUrl: parsedUrl.href,
      parsedUrl,
      resolvedAddress: preferred.address,
      family: preferred.family === 6 ? 6 : 4,
    };
  }

  /**
   * Creates a custom Node DNS lookup callback that always returns the
   * pre-validated IP address. This prevents DNS rebinding (TOCTOU) between
   * SSRF validation and the actual TCP/TLS connection.
   */
  createPinnedLookup(address: string, family: 4 | 6) {
    return (
      _hostname: string,
      options:
        | dns.LookupOptions
        | ((err: NodeJS.ErrnoException | null, addr: string, fam: number) => void),
      callback?: (err: NodeJS.ErrnoException | null, addr: any, fam?: number) => void,
    ) => {
      if (typeof options === 'function') {
        options(null, address, family);
        return;
      }

      if (callback) {
        if (options && options.all) {
          callback(null, [{ address, family }]);
        } else {
          callback(null, address, family);
        }
      }
    };
  }

  /**
   * Checks whether an IPv4 or IPv6 address falls into any non-public range.
   */
  isBlockedIp(ip: string): boolean {
    const clean = ip.trim().toLowerCase();
    const version = net.isIP(clean);

    if (version === 4) {
      return this.isBlockedIpv4(clean);
    }

    if (version === 6) {
      return this.isBlockedIpv6(clean);
    }

    // Unknown or malformed IP format -> fail closed
    return true;
  }

  private async lookupWithTimeout(
    hostname: string,
    timeoutMs: number,
  ): Promise<dns.LookupAddress[]> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        dns.promises.lookup(hostname, { all: true, verbatim: true }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('DNS lookup timed out')),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private isBlockedIpv4(ip: string): boolean {
    const parts = ip.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }

    const [a, b, c] = parts;

    if (a === 0) return true; // 0.0.0.0/8 (unspecified / current network)
    if (a === 10) return true; // 10.0.0.0/8 (RFC 1918 private)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918 private)
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol)
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
    if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 (6to4 relay)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918 private)
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
    if (a >= 224) return true; // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)

    return false;
  }

  /**
   * Uses a strict allowlist approach for IPv6:
   * Only globally routable IPv6 unicast addresses inside 2000::/3 are allowed,
   * minus special-use IANA sub-blocks (2001::/23, 2001:db8::/32, 2002::/16).
   * Everything outside 2000::/3 (including ::, ::1, ::/96 IPv4-compatible,
   * ::ffff:0:0/96 IPv4-mapped, ::ffff:0:0:0/96 IPv4-translated, 64:ff9b::/96,
   * 64:ff9b:1::/48, 100::/64, fc00::/7, fe80::/10, fec0::/10, ff00::/8) is blocked.
   */
  private isBlockedIpv6(ip: string): boolean {
    const noZone = ip.split('%')[0];
    const groups = this.expandIpv6ToGroups(noZone);
    if (!groups) return true;

    const [g0, g1] = groups;

    // Allowlist: only Global Unicast 2000::/3 (0x2000 .. 0x3fff) may be public
    if ((g0 & 0xe000) !== 0x2000) {
      return true;
    }

    // Block IANA special-use sub-blocks inside 2000::/3:
    // - 2001::/23 (covers Teredo 2001::/32, Benchmarking 2001:2::/48, ORCHID 2001:10::/28 & 2001:20::/28, IETF protocol assignments)
    if (g0 === 0x2001 && (g1 & 0xfe00) === 0x0000) {
      return true;
    }

    // - 2001:db8::/32 (Documentation)
    if (g0 === 0x2001 && g1 === 0x0db8) {
      return true;
    }

    // - 2002::/16 (6to4 tunneling, can embed private IPv4 addresses)
    if (g0 === 0x2002) {
      return true;
    }

    return false;
  }

  /**
   * Expands any valid IPv6 string (including :: compression and IPv4-embedded suffix)
   * into 8 16-bit integers so prefix comparisons are unambiguous.
   */
  private expandIpv6ToGroups(ip: string): number[] | null {
    let working = ip;

    if (working.includes('.')) {
      const lastColon = working.lastIndexOf(':');
      if (lastColon === -1) return null;
      const ipv4Part = working.slice(lastColon + 1);
      const octets = ipv4Part.split('.').map((n) => Number(n));
      if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
        return null;
      }
      const hi = ((octets[0] << 8) | octets[1]).toString(16);
      const lo = ((octets[2] << 8) | octets[3]).toString(16);
      working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
    }

    const halves = working.split('::');
    if (halves.length > 2) return null;

    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];

    let fullParts: string[];
    if (halves.length === 2) {
      const missing = 8 - (left.length + right.length);
      if (missing < 0) return null;
      fullParts = [...left, ...Array(missing).fill('0'), ...right];
    } else {
      if (left.length !== 8) return null;
      fullParts = left;
    }

    const groups = fullParts.map((part) => parseInt(part, 16));
    if (groups.length !== 8 || groups.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) {
      return null;
    }

    return groups;
  }
}
