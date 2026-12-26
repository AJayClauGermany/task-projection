import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Batch, TaskSource } from '../sources/types.ts';
import { anItem } from '../testing.ts';
import { Workspace } from './workspace.svelte.ts';

const connection = {
	provider: 'linear' as const,
	workspaceId: 'w',
	workspaceName: 'W',
	viewerId: 'u',
	viewerName: 'U'
};

/** The page of issues the sync is about to deliver. */
let deliver: (batch: Batch) => void;
let finish: () => void;
const source = {
	connection,
	persist: false,
	pull: (_cursor, emit) =>
		new Promise((resolve) => {
			deliver = emit;
			finish = () => resolve({ cursor: 'c', missing: [] });
		}),
	createItem: async (_team, title) => ({ items: [anItem({ key: 'linear:new', title })] })
} as Partial<TaskSource> as TaskSource;
vi.mock('../sources/index.ts', () => ({ openSource: () => source }));

beforeEach(() => {
	vi.useFakeTimers();
	const page = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
	vi.stubGlobal('document', page);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

test('a sync that began before a change does not undo it', async () => {
	const workspace = new Workspace([connection]);
	const stop = workspace.start();
	await vi.waitFor(() => expect(deliver).toBeDefined());

	const before = anItem({ key: 'linear:1', status: 'todo' });
	deliver({ items: [before, anItem({ key: 'linear:2' })] });
	await workspace.change(before, async () => ({ items: [{ ...before, status: 'done' }] }));
	await workspace.createItem('linear:t', 'Fresh', '');

	deliver({ items: [before] });
	finish();
	await vi.waitFor(() => expect(workspace.syncing).toBe(false));
	expect(workspace.tables.items.get('linear:1')?.status).toBe('done');
	// A full sync drops what it did not see, which must not include what was just created.
	expect([...workspace.tables.items.keys()]).toEqual(['linear:1', 'linear:2', 'linear:new']);

	// From the next sync on, the provider has the last word again.
	void workspace.sync();
	deliver({ items: [before] });
	finish();
	await vi.waitFor(() => expect(workspace.syncing).toBe(false));
	expect(workspace.tables.items.get('linear:1')?.status).toBe('todo');
	stop();
});
