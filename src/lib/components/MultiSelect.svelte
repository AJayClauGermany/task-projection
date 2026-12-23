<script lang="ts">
	import { MultiCombo } from '@svar-ui/svelte-core';

	interface Props {
		options: { id: string; label: string }[];
		value: string[];
		/** What it says while nothing is selected. */
		placeholder: string;
		title: string;
		onchange: (value: string[]) => void;
	}
	let { options, value, placeholder, title, onchange }: Props = $props();

	/** Pressing Enter while no option matches the typed text selects `undefined`. */
	const change = (ids: unknown[]) => onchange(ids.filter((id) => typeof id === 'string'));
</script>

<MultiCombo
	{options}
	{value}
	placeholder={value.length ? '' : placeholder}
	{title}
	checkboxes
	onchange={({ value }) => change(value)}
/>
