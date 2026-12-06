const dns = require('node:dns').promises;
const net = require('node:net');

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b] = address.split('.').map(Number);
    const c = Number(address.split('.')[2]);
    const reserved192 = a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99) || b === 168);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || reserved192 || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (family === 6) {
    const ip = address.toLowerCase();
    if (ip.startsWith('::ffff:')) return isPublicAddress(ip.slice('::ffff:'.length));
    // Only globally routable unicast IPv6 (2000::/3) is accepted.
    return /^2[0-9a-f]{3}:/i.test(ip) && !ip.startsWith('2001:db8:');
  }
  return false;
}

async function parsePublicWebUrl(value, { resolve = true, allowLocal = true } = {}) {
  let url;
  let input = String(value || '').trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(input)) input = `https://${input}`;
  try { url = new URL(input); } catch (_) { throw new Error('Enter a valid website URL.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('The target must be a valid HTTP or HTTPS URL without embedded credentials.');
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  const isDevOrLocalAllowed = process.env.NODE_ENV !== 'production' || process.env.ALLOW_LOCAL_PROXY === 'true' || allowLocal;
  if (isDevOrLocalAllowed && (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.endsWith('.localhost') || host.endsWith('.local'))) {
    return url;
  }

  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private and local network targets cannot be proxied in production.');
  }
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) throw new Error('Private and local network targets cannot be proxied in production.');
  } else if (resolve) {
    let addresses;
    try { addresses = await dns.lookup(host, { all: true, verbatim: true }); }
    catch (_) { throw new Error('The target hostname could not be resolved.'); }
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
      throw new Error('The target hostname must resolve only to public IP addresses.');
    }
  }
  return url;
}

module.exports = { parsePublicWebUrl, isPublicAddress };
