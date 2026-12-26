import { expect, test } from 'vitest';
import type { PullRequest } from './model.ts';
import { mainPull, parsePullUrl } from './pulls.ts';

test('recognizes pull requests of the usual hosts, and nothing else', () => {
	const label = (url: string) => parsePullUrl(url)?.label;
	expect(label('https://github.com/Acme/web/pull/8')).toBe('web#8');
	expect(label('https://git.acme.com/apps/tools/api/-/merge_requests/3')).toBe('api#3');
	expect(label('https://bitbucket.org/acme/web/pull-requests/5')).toBe('web#5');
	expect(parsePullUrl(' https://github.com/Acme/web/pull/8/files?w=1 ')?.url).toBe(
		'https://github.com/Acme/web/pull/8'
	);
	for (const other of [
		'https://github.com/Acme/web/issues/8',
		'https://github.com/Acme/web/pull/new',
		'https://github.com/Acme/web/pull/8x',
		'javascript:alert(1)//github.com/a/b/pull/8',
		''
	]) {
		expect(parsePullUrl(other)).toBeNull();
	}
});

test('the pull request that waits for someone is the main one', () => {
	const pull = (state: PullRequest['state']) => ({
		url: '',
		label: '',
		title: '',
		state,
		checks: null
	});
	const pulls = (['merged', 'draft', 'approved', 'closed'] as const).map(pull);
	expect(mainPull(pulls)?.state).toBe('approved');
	expect(mainPull([pull('merged'), pull('draft')])?.state).toBe('draft');
	expect(mainPull([])).toBeUndefined();
});
