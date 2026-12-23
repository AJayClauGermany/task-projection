import { bindings, defineConfig } from 'cf/config';

/**
 * Only used when building for Cloudflare. The app only sees variables listed here, and Cloudflare
 * requires each listed secret to be set, so delete the lines of any login you do not offer.
 */
export default defineConfig({
	worker: {
		name: 'task-projection',
		compatibilityDate: '2026-12-01',
		observability: { enabled: true },
		env: {
			// User names of accounts your team uses for its bots, separated by commas.
			BOT_ACCOUNTS: bindings.text(''),
			SESSION_SECRET: bindings.secret(),
			LINEAR_CLIENT_ID: bindings.secret(),
			LINEAR_CLIENT_SECRET: bindings.secret(),
			GITHUB_CLIENT_ID: bindings.secret(),
			GITHUB_CLIENT_SECRET: bindings.secret()
		}
	}
});
