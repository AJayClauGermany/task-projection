import type { Cookies } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import type { Connection } from '#lib/model.ts';
import { TokenError, type Credentials, type ServerProvider } from './provider.ts';
import { seal, unseal } from './seal.ts';

const MAX_AGE = 60 * 60 * 24 * 30;

/** One login at one provider. Lives only in that provider's encrypted cookie. */
export type Session = Credentials & { account: Connection };

const cookieName = (provider: ServerProvider) => `tp_${provider.id}`;

/** Checks the credentials with the provider and stores the login. False when they are rejected. */
export async function connect(
	cookies: Cookies,
	provider: ServerProvider,
	credentials: Credentials
): Promise<boolean> {
	const account = await provider.account(credentials);
	if (account) await save(cookies, provider, { ...credentials, account });
	return account !== null;
}

async function save(cookies: Cookies, provider: ServerProvider, session: Session) {
	if (!SESSION_SECRET) throw new Error('SESSION_SECRET is not set');
	const name = cookieName(provider);
	cookies.set(name, await seal(session, SESSION_SECRET, name), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: MAX_AGE
	});
}

export async function readSession(
	cookies: Cookies,
	provider: ServerProvider
): Promise<Session | null> {
	const name = cookieName(provider);
	const cookie = cookies.get(name);
	if (!cookie || !SESSION_SECRET) return null;
	return unseal<Session>(cookie, SESSION_SECRET, name);
}

/** Like readSession, but renews an access token that is about to expire. */
export async function freshSession(
	cookies: Cookies,
	provider: ServerProvider,
	operation: string
): Promise<Session | null> {
	const session = await readSession(cookies, provider);
	if (session?.kind !== 'oauth') return session;

	const { refreshToken, expiresAt = Infinity } = session.tokens;
	const left = expiresAt - Date.now();
	if (left > provider.refreshMarginMs) return session;
	if (provider.refreshOnlyOn && provider.refreshOnlyOn !== operation) {
		if (left > 0) return session;
		throw new Error('The access token expired during a sync. The next sync renews it.');
	}
	if (!refreshToken) {
		clearSession(cookies, provider);
		return null;
	}
	try {
		const renewed = {
			...session,
			tokens: await provider.refreshTokens(refreshToken)
		};
		await save(cookies, provider, renewed);
		return renewed;
	} catch (cause) {
		if (cause instanceof TokenError && cause.rejected) {
			clearSession(cookies, provider);
			return null;
		}
		throw cause;
	}
}

export function clearSession(cookies: Cookies, provider: ServerProvider) {
	cookies.delete(cookieName(provider), { path: '/' });
}
