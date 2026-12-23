import { error } from '@sveltejs/kit';
import { ACCOUNT_PROVIDERS, type AccountProvider } from '#lib/model.ts';
import { github } from './github/provider.ts';
import { linear } from './linear/provider.ts';
import type { ServerProvider } from './provider.ts';

export const providers: Readonly<Record<AccountProvider, ServerProvider>> = {
	linear,
	github
};

/** For route parameters and form fields. */
export function findProvider(id: unknown): ServerProvider {
	const known = ACCOUNT_PROVIDERS.find((provider) => provider === id);
	if (!known) error(404, 'Unknown provider');
	return providers[known];
}
