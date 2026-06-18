/**
 * Walrus storage client (testnet HTTP publisher/aggregator).
 *
 * Walrus is load-bearing in Aegis: the worker's job deliverable and the
 * oracle's behavioral-evidence record are both stored as Walrus blobs, and the
 * resulting blob IDs are written on-chain into the Job object. The dashboard
 * resolves them back through the aggregator so anyone can audit exactly what
 * was delivered and what evidence justified a slash.
 */
import { WALRUS_PUBLISHER, WALRUS_AGGREGATOR } from './config.js';

export interface StoredBlob {
  blobId: string;
  /** true if Walrus already had this content certified. */
  alreadyCertified: boolean;
  url: string;
  bytes: number;
}

export function aggregatorUrl(blobId: string): string {
  return `${WALRUS_AGGREGATOR}/v1/blobs/${blobId}`;
}

/** Store a UTF-8 string (or bytes) as a Walrus blob; returns its blob ID. */
export async function storeBlob(
  data: string | Uint8Array,
  epochs = 5,
): Promise<StoredBlob> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const body = new Blob([bytes as BlobPart]);
  const res = await fetch(`${WALRUS_PUBLISHER}/v1/blobs?epochs=${epochs}`, {
    method: 'PUT',
    body,
  });
  if (!res.ok) {
    throw new Error(`Walrus store failed: ${res.status} ${await res.text()}`);
  }
  const json: any = await res.json();
  // Response is one of { newlyCreated: { blobObject: { blobId } } }
  // or { alreadyCertified: { blobId } }.
  const blobId: string =
    json.newlyCreated?.blobObject?.blobId ?? json.alreadyCertified?.blobId;
  if (!blobId) throw new Error(`Walrus store: unexpected response ${JSON.stringify(json)}`);
  return {
    blobId,
    alreadyCertified: Boolean(json.alreadyCertified),
    url: aggregatorUrl(blobId),
    bytes: bytes.byteLength,
  };
}

/** Read a Walrus blob back as text. */
export async function readBlob(blobId: string): Promise<string> {
  const res = await fetch(aggregatorUrl(blobId));
  if (!res.ok) throw new Error(`Walrus read failed: ${res.status}`);
  return res.text();
}

/** Store a JSON object as a Walrus blob. */
export async function storeJson(obj: unknown, epochs = 5): Promise<StoredBlob> {
  return storeBlob(JSON.stringify(obj, null, 2), epochs);
}
