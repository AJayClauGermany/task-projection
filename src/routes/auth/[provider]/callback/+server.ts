import { redirect } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import { findProvider } from '#lib/server/providers.ts';
import { unseal } from '#lib/server/seal.ts';
import { connect } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, cookies, url }) => {
	const provider = findProvider(params.provider);
	const back = (error: string) => `/?accounts&error=${error}&provider=${provider.id}`;
	const pending = cookies.get('tp_oauth');
	cookies.delete('tp_oauth', { path: `/auth/${provider.id}` });

	if (url.searchParams.has('error')) redirect(303, back('denied'));

	const login =
		pending && SESSION_SECRET
			? await unseal<{ state: string; verifier: string }>(
					pending,
					SESSION_SECRET,
					`tp_oauth:${provider.id}`
				)
			: null;
	const code = url.searchParams.get('code');
	if (!login || !code || url.searchParams.get('state') !== login.state) {
		redirect(303, back('expired'));
	}

	let connected = false;
	try {
		const redirectUri = `${url.origin}/auth/${provider.id}/callback`;
		const tokens = await provider.exchangeCode(code, login.verifier, redirectUri);
		connected = await connect(cookies, provider, { kind: 'oauth', tokens });
	} catch (cause) {
		console.error(`Login with ${provider.id} failed:`, cause);
	}
	redirect(303, connected ? '/app' : back('failed'));
};
