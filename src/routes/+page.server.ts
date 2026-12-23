import { fail, redirect } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import { PROVIDERS } from '#lib/model.ts';
import { findProvider, providers } from '#lib/server/providers.ts';
import { connect, readSession } from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

const NOT_CONFIGURED = 'This login is not set up on this server yet.';
const ERRORS: Record<string, string> = {
	denied: 'The login was cancelled.',
	expired: 'That login attempt expired. Please try again.',
	failed: 'The login was not accepted. Please try again.',
	not_configured: NOT_CONFIGURED
};

export const load: PageServerLoad = async ({ cookies, url }) => {
	const accounts = await Promise.all(
		Object.values(providers).map(async (provider) => ({
			provider: provider.id,
			canUseOAuth: provider.canUseOAuth,
			keyPrefix: provider.keyPrefixes[0],
			connection: (await readSession(cookies, provider))?.account ?? null
		}))
	);
	const connected = accounts.some((account) => account.connection);
	// "?accounts" is the way back here to add or remove one.
	if (connected && !url.searchParams.has('accounts')) redirect(303, '/app');
	return {
		accounts,
		connected,
		canStoreSession: Boolean(SESSION_SECRET),
		error: {
			provider: url.searchParams.get('provider'),
			message: ERRORS[url.searchParams.get('error') ?? ''] ?? null
		}
	};
};

export const actions: Actions = {
	key: async ({ request, cookies }) => {
		const form = await request.formData();
		const provider = findProvider(form.get('provider'));
		const { label } = PROVIDERS[provider.id];
		const refuse = (status: number, message: string) =>
			fail(status, { provider: provider.id as string, message });
		if (!SESSION_SECRET) return refuse(503, NOT_CONFIGURED);

		const apiKey = String(form.get('apiKey') ?? '').trim();
		if (!provider.keyPrefixes.some((prefix) => apiKey.startsWith(prefix))) {
			const prefixes = provider.keyPrefixes.map((prefix) => `"${prefix}"`).join(' or ');
			return refuse(400, `That is not a ${label} key. They start with ${prefixes}.`);
		}

		let connected;
		try {
			connected = await connect(cookies, provider, { kind: 'key', apiKey });
		} catch {
			return refuse(502, `Could not reach ${label}. Please try again.`);
		}
		if (!connected) return refuse(400, `${label} rejected that key.`);
		redirect(303, '/app');
	}
};
