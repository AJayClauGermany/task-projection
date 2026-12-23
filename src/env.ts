import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value?.trim() || undefined;

export const variables = defineEnvVars({
	SESSION_SECRET: {
		description: 'Encrypts the login cookies. At least 32 characters.',
		schema: (value) => {
			const secret = optional(value);
			if (secret && secret.length < 32) {
				throw new Error('SESSION_SECRET must be at least 32 characters (openssl rand -base64 32)');
			}
			return secret;
		}
	},
	BOT_ACCOUNTS: {
		description: 'User names of accounts that are bots, separated by commas.',
		schema: optional
	},
	LINEAR_CLIENT_ID: {
		description: 'Linear OAuth client ID.',
		schema: optional
	},
	LINEAR_CLIENT_SECRET: {
		description: 'Linear OAuth client secret. Optional, because the flow uses PKCE.',
		schema: optional
	},
	GITHUB_CLIENT_ID: {
		description: 'Client ID of the GitHub App.',
		schema: optional
	},
	GITHUB_CLIENT_SECRET: {
		description: 'Client secret of the GitHub App.',
		schema: optional
	}
});
