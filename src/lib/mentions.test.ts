import { expect, test } from 'vitest';
import { awaited, splitMentions } from './mentions.ts';
import { aPerson } from './testing.ts';

const ada = aPerson();
const bot = aPerson({
	key: 'linear:bot',
	name: 'Acme Bot',
	handle: 'ada-bot',
	kind: 'agent'
});
const mentioned = (body: string) =>
	splitMentions(body, [ada, bot]).flatMap(({ text, person }) =>
		person ? [[text, person.key]] : []
	);

test('finds who a message addresses, and prefers the longest handle', () => {
	expect(mentioned('@Ada-Bot please help @ada.')).toEqual([
		['@Ada-Bot', 'linear:bot'],
		['@ada', 'linear:ada']
	]);
	expect(mentioned('See [Ada B](https://linear.app/acme/profiles/ada) here')).toEqual([
		['@ada', 'linear:ada']
	]);
});

test('reads the address of a profile as a mention', () => {
	expect(mentioned('https://linear.app/acme/profiles/ada, can you look?')).toEqual(
		mentioned('@ada, can you look?')
	);
	expect(mentioned('Ask https://linear.app/acme/profiles/ada.')).toHaveLength(1);
});

test('leaves everything else alone', () => {
	expect(mentioned('mail me@ada.dev, @adam, @ada-lovelace or `@ada`')).toEqual([]);
	const body = 'Hi @ada, is `x` ok?\nThanks';
	expect(
		splitMentions(body, [ada, bot])
			.map(({ text }) => text)
			.join('')
	).toBe(body);
});

test('knows whose answer is missing', () => {
	const ask = { author: ada, to: [bot] };
	expect(awaited([ask])).toEqual([bot]);
	expect(awaited([ask, { author: ada, to: [] }])).toEqual([bot]);
	expect(awaited([ask, { author: bot, to: [] }])).toEqual([]);
	expect(awaited([ask, { author: bot, to: [ada] }])).toEqual([ada]);
	expect(awaited([{ author: ada, to: [] }])).toEqual([]);
});
