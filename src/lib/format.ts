const MINUTE = 60_000;

/** 45m, 3h 20m, 2d 4h */
export function duration(ms: number): string {
	const minutes = Math.round(ms / MINUTE);
	if (minutes < 1) return ms > 0 ? '<1m' : '–';
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
	const days = Math.floor(hours / 24);
	return hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`;
}

export function ago(time: number, now: number): string {
	const minutes = Math.floor((now - time) / MINUTE);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes}m ago`;
	if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
	return `${Math.floor(minutes / (24 * 60))}d ago`;
}

const dayFormat = new Intl.DateTimeFormat(undefined, {
	month: 'short',
	day: 'numeric'
});
export const day = (time: number) => dayFormat.format(time);

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
	dateStyle: 'medium',
	timeStyle: 'short'
});
export const dateTime = (time: number) => dateTimeFormat.format(time);
