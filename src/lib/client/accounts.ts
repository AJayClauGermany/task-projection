import { connectionId, type Accounts, type Connection } from '../model.ts';
import { Cache } from './cache.ts';

const KEY = 'tp:accounts';

/** The accounts of the last visit. Opening with them shows cached data without asking the server. */
export function remembered(): Accounts | null {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? 'null');
	} catch {
		return null;
	}
}

/** Stores who is logged in now, and deletes the data of accounts that no longer are. */
export async function remember(accounts: Accounts) {
	const current = new Set(accounts.connections.map(connectionId));
	const gone = (remembered()?.connections ?? []).filter((c) => !current.has(connectionId(c)));
	try {
		if (current.size) localStorage.setItem(KEY, JSON.stringify(accounts));
		else localStorage.removeItem(KEY);
	} catch {
		// Not remembered; the current visit still works.
	}
	await Promise.all(gone.map((connection) => Cache.destroy(connectionId(connection))));
}

export async function forget(connection: Connection) {
	const id = connectionId(connection);
	const { connections = [], bots = [] } = remembered() ?? {};
	await remember({
		connections: connections.filter((c) => connectionId(c) !== id),
		bots
	});
	await Cache.destroy(id);
}
