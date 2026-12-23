import { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } from '$app/env/private';
import { TokenError, type Credentials, type ServerProvider, type TokenSet } from '../provider.ts';
import { OPERATIONS } from './operations.ts';

const API = 'https://api.github.com';
// GitHub refuses requests without a user agent, and Cloudflare Workers send none by default.
const HEADERS = {
	'user-agent': 'task-projection',
	accept: 'application/vnd.github+json'
};

const bearer = (credentials: Credentials) =>
	`Bearer ${credentials.kind === 'key' ? credentials.apiKey : credentials.tokens.accessToken}`;

async function requestToken(params: Record<string, string>): Promise<TokenSet> {
	const response = await fetch('https://github.com/login/oauth/access_token', {
		method: 'POST',
		headers: { ...HEADERS, accept: 'application/json' },
		body: new URLSearchParams({
			...params,
			client_id: GITHUB_CLIENT_ID ?? '',
			client_secret: GITHUB_CLIENT_SECRET ?? ''
		})
	});
	if (!response.ok) throw new TokenError(`GitHub token request failed (${response.status})`, false);

	// GitHub reports a refused grant with status 200 and an error in the body.
	const token = (await response.json()) as {
		access_token?: string;
		refresh_token?: string;
		expires_in?: number;
		error?: string;
	};
	if (!token.access_token) {
		const rejected = token.error === 'bad_refresh_token' || token.error === 'bad_verification_code';
		throw new TokenError(`GitHub token request failed (${token.error})`, rejected);
	}
	return {
		accessToken: token.access_token,
		refreshToken: token.refresh_token,
		expiresAt: token.expires_in ? Date.now() + token.expires_in * 1000 : undefined
	};
}

export const github: ServerProvider = {
	id: 'github',
	get canUseOAuth() {
		return Boolean(GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET);
	},
	keyPrefixes: ['github_pat_', 'ghp_'],
	operations: OPERATIONS,

	// Tokens last eight hours. Every sync starts with this operation, so it is never cut short.
	refreshMarginMs: 60 * 60 * 1000,
	refreshOnlyOn: 'repositories',

	/** A GitHub App has no scopes: what it may read is part of its registration. */
	authorizeUrl(redirectUri, state, challenge) {
		const params = new URLSearchParams({
			client_id: GITHUB_CLIENT_ID ?? '',
			redirect_uri: redirectUri,
			state,
			code_challenge: challenge,
			code_challenge_method: 'S256'
		});
		return `https://github.com/login/oauth/authorize?${params}`;
	},

	exchangeCode: (code, verifier, redirectUri) =>
		requestToken({ code, code_verifier: verifier, redirect_uri: redirectUri }),

	refreshTokens: (refreshToken) =>
		requestToken({ grant_type: 'refresh_token', refresh_token: refreshToken }),

	revoke: (accessToken) =>
		fetch(`${API}/applications/${GITHUB_CLIENT_ID}/token`, {
			method: 'DELETE',
			headers: {
				...HEADERS,
				authorization: `Basic ${btoa(`${GITHUB_CLIENT_ID}:${GITHUB_CLIENT_SECRET}`)}`
			},
			body: JSON.stringify({ access_token: accessToken })
		}),

	async account(credentials) {
		const response = await fetch(`${API}/user`, {
			headers: { ...HEADERS, authorization: bearer(credentials) }
		});
		if (response.status === 401) return null;
		if (!response.ok) throw new Error(`GitHub is unavailable (${response.status})`);
		const user = (await response.json()) as {
			id: number;
			login: string;
			name: string | null;
		};
		// GitHub has no workspace. What is shown is whatever this user may read.
		return {
			provider: 'github',
			workspaceId: String(user.id),
			workspaceName: 'GitHub',
			viewerId: String(user.id),
			viewerName: user.name || user.login
		};
	},

	async query(credentials, document, variables) {
		const response = await fetch(`${API}/graphql`, {
			method: 'POST',
			headers: {
				...HEADERS,
				'content-type': 'application/json',
				authorization: bearer(credentials)
			},
			body: JSON.stringify({ query: document, variables })
		});
		// GitHub says when the limit resets, not how long to wait.
		if (
			response.headers.get('x-ratelimit-remaining') !== '0' ||
			response.headers.has('retry-after')
		) {
			return response;
		}
		const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
		const headers = new Headers(response.headers);
		headers.set('retry-after', String(Math.max(60, Math.ceil((reset - Date.now()) / 1000))));
		return new Response(response.body, { status: response.status, headers });
	}
};
