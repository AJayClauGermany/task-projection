import { bindings, defineConfig } from 'cf/config';

/**
 * Only used when building for Cloudflare. The app only sees variables listed here, and Cloudflare
 * requires each listed secret to be set. Without a Linear OAuth app, delete the two LINEAR_ lines.
 */
export default defineConfig({
	worker: {
		name: 'task-projection',
		compatibilityDate: '2026-12-01',
		observability: { enabled: true },
		env: {
			SESSION_SECRET: bindings.secret(),
			LINEAR_CLIENT_ID: bindings.secret(),
			LINEAR_CLIENT_SECRET: bindings.secret()
		}
	}
});
