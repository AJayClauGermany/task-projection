import { LINEAR_CLIENT_ID, LINEAR_CLIENT_SECRET } from '$app/env/private';

const TOKEN_URL = 'https://api.linear.app/oauth/token';
const REVOKE_URL = 'https://api.linear.app/oauth/revoke';

export interface TokenSet {
	accessToken: string;
	refreshToken?: string;
	/** Epoch ms. */
	expiresAt: number;
}

/** `rejected` means Linear refused the grant; anything else may work on a retry. */
export class TokenError extends Error {
	constructor(
		message: string,
		readonly rejected: boolean
	) {
		super(message);
	}
}

export function authorizeUrl(redirectUri: string, state: string, challenge: string): string {
	const url = new URL('https://linear.app/oauth/authorize');
	url.search = new URLSearchParams({
		client_id: LINEAR_CLIENT_ID ?? '',
		redirect_uri: redirectUri,
		response_type: 'code',
		scope: 'read',
		state,
		code_challenge: challenge,
		code_challenge_method: 'S256'
	}).toString();
	return url.href;
}

async function requestToken(params: Record<string, string>): Promise<TokenSet> {
	const body = new URLSearchParams({ ...params, client_id: LINEAR_CLIENT_ID ?? '' });
	if (LINEAR_CLIENT_SECRET) body.set('client_secret', LINEAR_CLIENT_SECRET);

	const response = await fetch(TOKEN_URL, { method: 'POST', body });
	if (!response.ok) {
		const rejected = response.status === 400 || response.status === 401;
		throw new TokenError(`Linear token request failed (${response.status})`, rejected);
	}
	const token = (await response.json()) as {
		access_token: string;
		refresh_token?: string;
		expires_in: number;
	};
	return {
		accessToken: token.access_token,
		refreshToken: token.refresh_token,
		expiresAt: Date.now() + token.expires_in * 1000
	};
}

export function exchangeCode(code: string, verifier: string, redirectUri: string) {
	return requestToken({
		grant_type: 'authorization_code',
		code,
		code_verifier: verifier,
		redirect_uri: redirectUri
	});
}

/**
 * Linear rotates refresh tokens but accepts the old one again for 30 minutes and returns the same
 * replacement, so two tabs refreshing at once are safe without a server-side lock.
 */
export function refreshTokens(refreshToken: string) {
	return requestToken({ grant_type: 'refresh_token', refresh_token: refreshToken });
}

export async function revokeToken(token: string): Promise<void> {
	await fetch(REVOKE_URL, { method: 'POST', body: new URLSearchParams({ token }) });
}
