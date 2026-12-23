import process from 'node:process';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

/**
 * Vercel and Cloudflare are both first-class. Each platform's build sets its own variable
 * (`VERCEL`, `WORKERS_CI`); DEPLOY_TARGET overrides it for local builds.
 */
const target =
	process.env.DEPLOY_TARGET ?? (process.env.WORKERS_CI ? 'cloudflare' : 'vercel');

if (target !== 'cloudflare' && target !== 'vercel') {
	throw new Error(`DEPLOY_TARGET must be "cloudflare" or "vercel", got "${target}"`);
}

const { default: adapter } =
	target === 'cloudflare'
		? await import('@sveltejs/adapter-cloudflare')
		: await import('@sveltejs/adapter-vercel');

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			}
		})
	],
	test: { include: ['src/**/*.test.ts'] }
});
