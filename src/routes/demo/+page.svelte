<script lang="ts">
	import Dashboard from '#lib/components/Dashboard.svelte';
	import { DEMO_CONNECTION } from '#lib/sources/demo.ts';
</script>

<Dashboard connections={[DEMO_CONNECTION]} />
