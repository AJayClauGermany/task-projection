import type { Cookies } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import type { Connection } from '#lib/model.ts';
import { seal, unseal } from '../seal.ts';
import { refreshTokens, TokenError, type TokenSet } from './oauth.ts';

const COOKIE = 'tp_linear';
const MAX_AGE = 60 * 60 * 24 * 30;
const REFRESH_MARGIN = 5 * 60 * 1000;
const GRAPHQL_URL = 'https://api.linear.app/graphql';

/** Everything needed to call Linear for one user. Lives only in the encrypted cookie. */
export type LinearSession = { account: Connection } & (
	| { kind: 'oauth'; tokens: TokenSet }
	| { kind: 'key'; apiKey: string }
);

type Credentials = { kind: 'oauth'; tokens: TokenSet } | { kind: 'key'; apiKey: string };

export function linearFetch(credentials: Credentials, query: string, variables: unknown = {}) {
	// Linear wants a bare personal API key, but "Bearer" for OAuth tokens.
	const authorization =
		credentials.kind === 'key' ? credentials.apiKey : `Bearer ${credentials.tokens.accessToken}`;
	return fetch(GRAPHQL_URL, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization },
		body: JSON.stringify({ query, variables })
	});
}

/** Checks the credentials against Linear and stores the session. False when Linear rejects them. */
export async function connect(cookies: Cookies, credentials: Credentials): Promise<boolean> {
	const response = await linearFetch(
		credentials,
		'query Account { viewer { id displayName } organization { id name } }'
	);
	if (response.status === 400 || response.status === 401) return false;
	if (!response.ok) throw new Error(`Linear is unavailable (${response.status})`);

	const { data } = (await response.json()) as {
		data?: {
			viewer: { id: string; displayName: string };
			organization: { id: string; name: string };
		};
	};
	if (!data) return false;

	await save(cookies, {
		...credentials,
		account: {
			provider: 'linear',
			workspaceId: data.organization.id,
			workspaceName: data.organization.name,
			viewerId: data.viewer.id,
			viewerName: data.viewer.displayName
		}
	});
	return true;
}

async function save(cookies: Cookies, session: LinearSession) {
	if (!SESSION_SECRET) throw new Error('SESSION_SECRET is not set');
	cookies.set(COOKIE, await seal(session, SESSION_SECRET, COOKIE), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: MAX_AGE
	});
}

export async function readSession(cookies: Cookies): Promise<LinearSession | null> {
	const cookie = cookies.get(COOKIE);
	if (!cookie || !SESSION_SECRET) return null;
	return unseal<LinearSession>(cookie, SESSION_SECRET, COOKIE);
}

/** Like readSession, but with an access token that is good for at least a few more minutes. */
export async function freshSession(cookies: Cookies): Promise<LinearSession | null> {
	const session = await readSession(cookies);
	if (session?.kind !== 'oauth' || session.tokens.expiresAt - Date.now() > REFRESH_MARGIN) {
		return session;
	}
	if (!session.tokens.refreshToken) {
		clearSession(cookies);
		return null;
	}
	try {
		const renewed = { ...session, tokens: await refreshTokens(session.tokens.refreshToken) };
		await save(cookies, renewed);
		return renewed;
	} catch (cause) {
		if (cause instanceof TokenError && cause.rejected) {
			clearSession(cookies);
			return null;
		}
		throw cause;
	}
}

export function clearSession(cookies: Cookies) {
	cookies.delete(COOKIE, { path: '/' });
}
