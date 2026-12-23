import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value?.trim() || undefined;

export const variables = defineEnvVars({
	SESSION_SECRET: {
		description: 'Encrypts the login cookie. At least 32 characters.',
		schema: (value) => {
			const secret = optional(value);
			if (secret && secret.length < 32) {
				throw new Error('SESSION_SECRET must be at least 32 characters (openssl rand -base64 32)');
			}
			return secret;
		}
	},
	LINEAR_CLIENT_ID: { description: 'Linear OAuth client ID.', schema: optional },
	LINEAR_CLIENT_SECRET: {
		description: 'Linear OAuth client secret. Optional, because the flow uses PKCE.',
		schema: optional
	}
});
