import { expect, test } from 'vitest';
import { seal, unseal } from './seal.ts';

const SECRET = 'a-secret-that-is-long-enough-for-tests';

test('round trips a value', async () => {
	const sealed = await seal({ token: 'päss' }, SECRET, 'cookie');
	expect(sealed).not.toContain('päss');
	expect(await unseal(sealed, SECRET, 'cookie')).toEqual({ token: 'päss' });
});

test('rejects another secret, another purpose, tampering and junk', async () => {
	const sealed = await seal({ token: 'x' }, SECRET, 'cookie');
	const flipped = sealed.slice(0, 20) + (sealed[20] === 'A' ? 'B' : 'A') + sealed.slice(21);
	expect(await unseal(sealed, `${SECRET}!`, 'cookie')).toBeNull();
	expect(await unseal(sealed, SECRET, 'other')).toBeNull();
	expect(await unseal(flipped, SECRET, 'cookie')).toBeNull();
	expect(await unseal('not base64 !!', SECRET, 'cookie')).toBeNull();
	expect(await unseal('', SECRET, 'cookie')).toBeNull();
});
