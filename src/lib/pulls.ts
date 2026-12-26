import type { PullRequest, PullState } from './model.ts';

/** GitHub, GitLab and Bitbucket, also on a company's own server. */
const PATTERNS = [
	/^https:\/\/[^/]+\/[^/]+\/([^/]+)\/pull\/(\d+)(?=$|[/?#])/,
	/^https:\/\/[^/]+\/(?:[^/]+\/)+([^/]+)\/-\/merge_requests\/(\d+)(?=$|[/?#])/,
	/^https:\/\/[^/]+\/(?:[^/]+\/)+([^/]+)\/pull-requests\/(\d+)(?=$|[/?#])/
];

/** The address without what follows the number, such as "/files". Null when it is something else. */
export function parsePullUrl(text: string): { url: string; label: string } | null {
	for (const pattern of PATTERNS) {
		const match = pattern.exec(text.trim());
		if (match) return { url: match[0], label: `${match[1]}#${match[2]}` };
	}
	return null;
}

export const isOnGitHub = (url: string) => url.startsWith('https://github.com/');

/** What still needs someone comes first. */
const ORDER: PullState[] = ['changes_requested', 'approved', 'open', 'draft', 'merged', 'closed'];
const rank = ({ state }: PullRequest) => (state ? ORDER.indexOf(state) : ORDER.indexOf('merged'));

/** The one to show where there is only room for one. */
export const mainPull = (pulls: PullRequest[]): PullRequest | undefined =>
	[...pulls].sort((a, b) => rank(a) - rank(b))[0];

/** Joins what several providers know about the pull requests of one item. Later lists win. */
export function mergePulls(lists: PullRequest[][]): PullRequest[] {
	const byUrl = new Map<string, PullRequest>();
	for (const pull of lists.flat()) {
		const url = pull.url.toLowerCase();
		if (pull.state || !byUrl.has(url)) byUrl.set(url, pull);
	}
	return [...byUrl.values()];
}
