<script lang="ts">
	import { Button, Segmented, TextArea } from '@svar-ui/svelte-core';
	import { dateTime } from '../format.ts';
	import { awaited, splitMentions } from '../mentions.ts';
	import { isOpen, PROVIDERS, type Comment, type Person, type WorkItem } from '../model.ts';
	import { COMMENTS } from '../sources/common.ts';
	import PersonTag from './PersonTag.svelte';
	import Problem from './Problem.svelte';

	interface Props {
		/** The item at each provider that has it. */
		places: WorkItem[];
		/** The one whose conversation this is. */
		place: WorkItem;
		onplace: (key: string) => void;
		comments: Comment[] | 'loading' | 'failed';
		send: (item: WorkItem, body: string) => Promise<unknown>;
		/** Everyone who could be addressed, with the handles of the item's provider. */
		mentionable: Person[];
		/** The person as shown elsewhere: merged across providers, and known to be a bot or not. */
		identify: (person: Person) => Person;
	}
	let { places, place, onplace, comments, send, mentionable, identify }: Props = $props();

	let draft = $state('');
	let sending = $state(false);
	let problem = $state.raw<unknown>(null);

	async function post(event: SubmitEvent) {
		event.preventDefault();
		const body = draft.trim();
		if (!body || sending) return;
		sending = true;
		problem = null;
		try {
			await send(place, body);
			draft = '';
		} catch (cause) {
			problem = cause;
		}
		sending = false;
	}

	const messages = $derived(typeof comments === 'string' ? [] : read(comments));
	const waiting = $derived(isOpen(place.status) ? awaited(messages) : []);

	function read(comments: Comment[]) {
		const authors = comments.flatMap(({ author }) => author ?? []);
		const reachable = new Map([...authors, ...mentionable].map((person) => [person.key, person]));
		return comments.map((comment) => {
			const segments = splitMentions(comment.body, reachable.values()).map(({ text, person }) => ({
				text,
				person: person && identify(person)
			}));
			const to = new Map(segments.flatMap(({ person }) => (person ? [[person.key, person]] : [])));
			return {
				...comment,
				author: comment.author && identify(comment.author),
				segments,
				to: [...to.values()]
			};
		});
	}
	const isBot = (person: Person | null) => person?.kind === 'agent';
</script>

<h3>Conversation</h3>
{#if places.length > 1}
	<div class="places">
		<Segmented
			options={places.map(({ key, provider }) => ({ id: key, label: PROVIDERS[provider].label }))}
			value={place.key}
			onchange={({ value }) => onplace(String(value))}
		/>
	</div>
{/if}
{#if comments === 'loading'}
	<p class="muted">Loading messages…</p>
{:else if comments === 'failed'}
	<p class="muted">
		The messages could not be loaded from {PROVIDERS[place.provider].label}.
	</p>
{:else}
	{#if waiting.length}
		<p class="waiting">
			Waiting for an answer from {#each waiting as person (person.key)}<PersonTag
					people={[person]}
				/>{/each}
		</p>
	{/if}
	{#if messages.length === COMMENTS}<p class="muted">Only the latest {COMMENTS} messages.</p>{/if}
	{#each messages as { key, author, to, segments, url, createdAt } (key)}
		<article class={{ bot: isBot(author) || to.some(isBot) }}>
			<header>
				{#if author}<PersonTag people={[author]} />{:else}<span class="muted">Deleted account</span
					>{/if}
				{#if to.length}
					<span class="muted">to</span>
					{#each to as person (person.key)}<PersonTag people={[person]} />{/each}
				{/if}
			</header>
			<p class="body">
				{#each segments as { text, person }, i (i)}{#if person}<mark
							class={{ 'to-bot': isBot(person) }}
							title={isBot(person) ? 'A bot' : 'A person'}>{text}</mark
						>{:else}{text}{/if}{/each}
			</p>
			<a class="muted" href={url} target="_blank" rel="noreferrer">{dateTime(createdAt)}</a>
		</article>
	{:else}
		<p class="muted">No messages yet.</p>
	{/each}
{/if}

<form onsubmit={post}>
	<TextArea
		bind:value={draft}
		title="Your message"
		placeholder="Write a message. Use @ to address someone."
		disabled={sending}
	/>
	<Problem error={problem} />
	<div class="send">
		<Button type="primary" disabled={sending || !draft.trim()}>
			{sending ? 'Sending…' : `Send to ${PROVIDERS[place.provider].label}`}
		</Button>
	</div>
</form>

<style>
	h3 {
		margin: 22px 0 6px;
		font-size: 14px;
	}
	.muted {
		color: var(--text-2);
		font-size: 13px;
	}
	.waiting,
	header {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}
	.waiting {
		margin-bottom: 8px;
	}
	article {
		padding: 10px 0 10px 12px;
		border-top: 1px solid var(--line);
		border-left: 3px solid transparent;
	}
	/* The same color as the "Bot" tag: this message is to or from a bot. */
	.bot {
		border-left-color: var(--bot);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.send {
		display: flex;
		justify-content: flex-end;
	}
	.places {
		margin-bottom: 8px;
	}
	.body {
		margin: 4px 0;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	mark {
		border-radius: 4px;
		padding: 0 3px;
		background: var(--raised);
		color: inherit;
		font-weight: 600;
	}
	.to-bot {
		background: var(--bot);
		color: var(--on-bot);
	}
</style>
