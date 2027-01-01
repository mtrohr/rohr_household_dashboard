import { lookup } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

/** True for addresses on this machine, the home network, or another reserved range. */
export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (mapped) return isPrivateAddress(mapped);
  return blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

export class FetchError extends Error {}

export interface TextResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export type GetText = (url: string, headers?: Record<string, string>) => Promise<TextResponse>;

const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

function send(url: URL, headers: Record<string, string>): Promise<IncomingMessage> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isPrivateAddress(host)) return Promise.reject(new FetchError('That address is not allowed.'));
  return new Promise((resolve, reject) => {
    const start = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = start(url, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Checks the address the socket actually uses, so a changing DNS answer cannot slip through.
      lookup: (hostname, options, callback) => {
        lookup(hostname, { ...options, all: true }, (error, addresses) => {
          if (error) return callback(error, '', 4);
          if (addresses.some((a) => isPrivateAddress(a.address))) {
            return callback(new FetchError('That address is not allowed.'), '', 4);
          }
          if (options.all) return (callback as (e: null, a: typeof addresses) => void)(null, addresses);
          callback(null, addresses[0]!.address, addresses[0]!.family);
        });
      },
    });
    request.on('response', resolve);
    request.on('error', reject);
    request.end();
  });
}

/** GET for addresses a parent typed in. Refuses private networks on every hop and caps size and time. */
export const safeGet: GetText = async (address, headers = {}) => {
  let url = new URL(address);
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new FetchError('Use an http or https address.');
    const response = await send(url, { 'user-agent': 'FamilyHub', ...headers });
    const status = response.statusCode ?? 0;
    const location = response.headers.location;
    if (status >= 300 && status < 400 && status !== 304 && location) {
      response.resume();
      url = new URL(location, url);
      continue;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > MAX_BYTES) throw new FetchError('That file is too large.');
      chunks.push(chunk);
    }
    const plain = Object.entries(response.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : (v ?? '')]);
    return { status, headers: Object.fromEntries(plain), body: Buffer.concat(chunks).toString('utf8') };
  }
  throw new FetchError('Too many redirects.');
};
