import { fail, redirect } from '@sveltejs/kit';
import { LINEAR_CLIENT_ID, SESSION_SECRET } from '$app/env/private';
import { connect, readSession } from '#lib/server/linear/connection.ts';
import type { Actions, PageServerLoad } from './$types';

const ERRORS: Record<string, string> = {
	denied: 'Linear login was cancelled.',
	expired: 'That login attempt expired. Please try again.',
	failed: 'Linear did not accept the login. Please try again.',
	not_configured: 'Linear login is not set up on this server yet.'
};

export const load: PageServerLoad = async ({ cookies, url }) => {
	if (await readSession(cookies)) redirect(303, '/app');
	return {
		canStoreSession: Boolean(SESSION_SECRET),
		canUseOAuth: Boolean(SESSION_SECRET && LINEAR_CLIENT_ID),
		error: ERRORS[url.searchParams.get('error') ?? ''] ?? null
	};
};

export const actions: Actions = {
	key: async ({ request, cookies }) => {
		if (!SESSION_SECRET) return fail(503, { message: ERRORS.not_configured });

		const apiKey = String((await request.formData()).get('apiKey') ?? '').trim();
		if (!apiKey.startsWith('lin_api_')) {
			return fail(400, { message: 'Linear personal API keys start with "lin_api_".' });
		}

		let connected;
		try {
			connected = await connect(cookies, { kind: 'key', apiKey });
		} catch {
			return fail(502, { message: 'Could not reach Linear. Please try again.' });
		}
		if (!connected) return fail(400, { message: 'Linear rejected that API key.' });
		redirect(303, '/app');
	}
};
