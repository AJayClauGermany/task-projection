/**
 * Authenticated encryption for cookies (AES-256-GCM through WebCrypto, so it runs unchanged on
 * Node and Workers). `purpose` is bound to the ciphertext: a value sealed for one cookie cannot
 * be replayed in another.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
	const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function importKey(secret: string): Promise<CryptoKey> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
	return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(value: unknown, secret: string, purpose: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const encrypted = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv, additionalData: encoder.encode(purpose) },
		await importKey(secret),
		encoder.encode(JSON.stringify(value))
	);
	const out = new Uint8Array(iv.length + encrypted.byteLength);
	out.set(iv);
	out.set(new Uint8Array(encrypted), iv.length);
	return toBase64Url(out);
}

/** Returns null for anything that was not sealed with this secret and purpose. */
export async function unseal<T>(
	sealed: string,
	secret: string,
	purpose: string
): Promise<T | null> {
	try {
		const bytes = fromBase64Url(sealed);
		const decrypted = await crypto.subtle.decrypt(
			{
				name: 'AES-GCM',
				iv: bytes.subarray(0, 12),
				additionalData: encoder.encode(purpose)
			},
			await importKey(secret),
			bytes.subarray(12)
		);
		return JSON.parse(decoder.decode(decrypted)) as T;
	} catch {
		return null;
	}
}

export function randomToken(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** PKCE S256 challenge. */
export async function sha256Base64Url(text: string): Promise<string> {
	return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
}
