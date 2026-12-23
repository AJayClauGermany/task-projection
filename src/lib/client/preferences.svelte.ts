import type { Key, Person } from '../model.ts';

/** Small per-device settings. Storage can be blocked, so every access may fail quietly. */
function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Not remembered; the current visit still works.
	}
}

export class Theme {
	#system = matchMedia('(prefers-color-scheme: dark)');
	dark = $state(false);

	constructor() {
		const saved = read('tp:theme');
		this.dark = saved ? saved === 'dark' : this.#system.matches;
	}

	toggle() {
		this.dark = !this.dark;
		const name = this.dark ? 'dark' : 'light';
		document.documentElement.dataset.theme = name;
		write('tp:theme', name);
	}
}

export interface SavedView {
	name: string;
	/** The view's URL query, which holds both the tab and the filters. */
	query: string;
}

/** Views each person saves for themselves. To share one, they share its link. */
export class SavedViews {
	#key: string;
	list = $state.raw<SavedView[]>([]);

	/** The scope is not the set of accounts, or connecting another one would hide all views. */
	constructor(scope: 'app' | 'demo') {
		this.#key = `tp:views:${scope}`;
		try {
			this.list = JSON.parse(read(this.#key) ?? '[]');
		} catch {
			this.list = [];
		}
	}

	save(view: SavedView) {
		this.#set([...this.list.filter((other) => other.name !== view.name), view]);
	}

	remove(name: string) {
		this.#set(this.list.filter((view) => view.name !== name));
	}

	#set(list: SavedView[]) {
		this.list = list;
		write(this.#key, JSON.stringify(list));
	}
}

/**
 * Which accounts are bots, although their provider takes them for people. The server can name some
 * for the whole team; each person can add more for themselves.
 */
export class BotAccounts {
	#storage: string;
	#shared: ReadonlySet<string>;
	keys = $state.raw<Key[]>([]);

	constructor(scope: 'app' | 'demo', handles: string[]) {
		this.#storage = `tp:bots:${scope}`;
		this.#shared = new Set(handles.map((handle) => handle.replace(/^@/, '').toLowerCase()));
		try {
			this.keys = JSON.parse(read(this.#storage) ?? '[]');
		} catch {
			this.keys = [];
		}
	}

	set(keys: Key[]) {
		this.keys = keys;
		write(this.#storage, JSON.stringify(keys));
	}

	isShared = (person: Person) => this.#shared.has(person.handle.toLowerCase());
	has = (person: Person) => this.keys.includes(person.key) || this.isShared(person);
}
