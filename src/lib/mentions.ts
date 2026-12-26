import type { Person } from './model.ts';

export interface Segment {
	text: string;
	/** Set where the text addresses someone. */
	person?: Person;
}

/** Linear writes a mention as a link to the profile in some places, or just as its address. */
const PROFILE_LINK =
	/\[[^\]]*\]\(https:\/\/linear\.app\/[^/)]+\/profiles\/([^)\s]+)\)|https:\/\/linear\.app\/[^/\s]+\/profiles\/([\w%-]+(?:\.[\w%-]+)*)/g;

/** Finds who a message addresses. An @ that belongs to nobody we know stays plain text. */
export function splitMentions(body: string, people: Iterable<Person>): Segment[] {
	const text = body.replace(PROFILE_LINK, (_, linked?: string, plain?: string) => `@${decodeURIComponent(linked ?? plain ?? '')}`);
	const lower = text.toLowerCase();
	const known = [...people]
		.filter((person) => person.handle)
		.map((person) => ({ person, handle: person.handle.toLowerCase() }))
		// Handles can contain spaces, and one can be the start of another.
		.sort((a, b) => b.handle.length - a.handle.length);

	const segments: Segment[] = [];
	let done = 0;
	for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
		if (at > 0 && /[\w`/]/.test(text[at - 1])) continue;
		const match = known.find(
			({ handle }) =>
				lower.startsWith(handle, at + 1) && !/[\w-]/.test(text[at + 1 + handle.length] ?? '')
		);
		if (!match) continue;
		if (at > done) segments.push({ text: text.slice(done, at) });
		done = at + 1 + match.handle.length;
		segments.push({ text: text.slice(at, done), person: match.person });
	}
	if (done < text.length) segments.push({ text: text.slice(done) });
	return segments;
}

/** Whoever the last message with a mention addressed and who has not written since. */
export function awaited(messages: { author: Person | null; to: Person[] }[]): Person[] {
	const last = messages.findLastIndex((message) => message.to.length > 0);
	if (last === -1) return [];
	const answered = new Set(messages.slice(last).map((message) => message.author?.key));
	return messages[last].to.filter((person) => !answered.has(person.key));
}
