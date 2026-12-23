import { redirect } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import { connect } from '#lib/server/linear/connection.ts';
import { exchangeCode } from '#lib/server/linear/oauth.ts';
import { unseal } from '#lib/server/seal.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, url }) => {
	const pending = cookies.get('tp_oauth');
	cookies.delete('tp_oauth', { path: '/auth/linear' });

	if (url.searchParams.has('error')) redirect(303, '/?error=denied');

	const login =
		pending && SESSION_SECRET
			? await unseal<{ state: string; verifier: string }>(pending, SESSION_SECRET, 'tp_oauth')
			: null;
	const code = url.searchParams.get('code');
	if (!login || !code || url.searchParams.get('state') !== login.state) {
		redirect(303, '/?error=expired');
	}

	let connected = false;
	try {
		const redirectUri = `${url.origin}/auth/linear/callback`;
		const tokens = await exchangeCode(code, login.verifier, redirectUri);
		connected = await connect(cookies, { kind: 'oauth', tokens });
	} catch (cause) {
		console.error('Linear login failed:', cause);
	}
	redirect(303, connected ? '/app' : '/?error=failed');
};
