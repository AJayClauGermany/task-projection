import { LINEAR_CLIENT_ID, LINEAR_CLIENT_SECRET } from '$app/env/private';
import { TokenError, type Credentials, type ServerProvider, type TokenSet } from '../provider.ts';
import { ACCOUNT, OPERATIONS } from './operations.ts';

const API = 'https://api.linear.app';

async function requestToken(params: Record<string, string>): Promise<TokenSet> {
	const body = new URLSearchParams({
		...params,
		client_id: LINEAR_CLIENT_ID ?? ''
	});
	if (LINEAR_CLIENT_SECRET) body.set('client_secret', LINEAR_CLIENT_SECRET);

	const response = await fetch(`${API}/oauth/token`, { method: 'POST', body });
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

function query(credentials: Credentials, document: string, variables: unknown) {
	// Linear wants a bare personal API key, but "Bearer" for OAuth tokens.
	const authorization =
		credentials.kind === 'key' ? credentials.apiKey : `Bearer ${credentials.tokens.accessToken}`;
	return fetch(`${API}/graphql`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization },
		body: JSON.stringify({ query: document, variables })
	});
}

export const linear: ServerProvider = {
	id: 'linear',
	// The secret is optional, because the flow uses PKCE.
	get canUseOAuth() {
		return Boolean(LINEAR_CLIENT_ID);
	},
	keyPrefixes: ['lin_api_'],
	operations: OPERATIONS,
	query,

	/**
	 * Linear rotates refresh tokens but accepts the old one again for 30 minutes and returns the same
	 * replacement, so any request may refresh, even several at once.
	 */
	refreshMarginMs: 5 * 60 * 1000,

	authorizeUrl(redirectUri, state, challenge) {
		const params = new URLSearchParams({
			client_id: LINEAR_CLIENT_ID ?? '',
			redirect_uri: redirectUri,
			response_type: 'code',
			// Narrower than `write`. The second covers issues with their attachments, new and existing.
			scope: 'read,issues:create,comments:create',
			state,
			code_challenge: challenge,
			code_challenge_method: 'S256'
		});
		return `https://linear.app/oauth/authorize?${params}`;
	},

	exchangeCode: (code, verifier, redirectUri) =>
		requestToken({
			grant_type: 'authorization_code',
			code,
			code_verifier: verifier,
			redirect_uri: redirectUri
		}),

	refreshTokens: (refreshToken) =>
		requestToken({ grant_type: 'refresh_token', refresh_token: refreshToken }),

	revoke: (token) =>
		fetch(`${API}/oauth/revoke`, {
			method: 'POST',
			body: new URLSearchParams({ token })
		}),

	async account(credentials) {
		const response = await query(credentials, ACCOUNT, {});
		if (response.status === 400 || response.status === 401) return null;
		if (!response.ok) throw new Error(`Linear is unavailable (${response.status})`);
		const { data } = (await response.json()) as {
			data?: {
				viewer: { id: string; displayName: string };
				organization: { id: string; name: string };
			};
		};
		if (!data) return null;
		return {
			provider: 'linear',
			workspaceId: data.organization.id,
			workspaceName: data.organization.name,
			viewerId: data.viewer.id,
			viewerName: data.viewer.displayName
		};
	}
};
