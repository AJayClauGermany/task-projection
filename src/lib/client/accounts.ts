import { connectionId, type Connection } from '../model.ts';
import { Cache } from './cache.ts';

const KEY = 'tp:connections';

/** The accounts of the last visit. Opening with them shows cached data without asking the server. */
export function remembered(): Connection[] | null {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? 'null');
	} catch {
		return null;
	}
}

/** Stores who is logged in now, and deletes the data of accounts that no longer are. */
export async function remember(connections: Connection[]) {
	const current = new Set(connections.map(connectionId));
	const gone = (remembered() ?? []).filter((connection) => !current.has(connectionId(connection)));
	try {
		if (connections.length) localStorage.setItem(KEY, JSON.stringify(connections));
		else localStorage.removeItem(KEY);
	} catch {
		// Not remembered; the current visit still works.
	}
	await Promise.all(gone.map((connection) => Cache.destroy(connectionId(connection))));
}

export async function forget(connection: Connection) {
	const id = connectionId(connection);
	await remember((remembered() ?? []).filter((other) => connectionId(other) !== id));
	await Cache.destroy(id);
}
