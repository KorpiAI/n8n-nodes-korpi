const assert = require('node:assert/strict');
const test = require('node:test');
const { runtime, credential } = require('./runtime.cjs');

const base = 'https://backend.korpi.ai/automations/v1';
const clip = { operation: 'createVideo', prompt: ' Sunlit trees ', durationSeconds: 6 };

test('credential tests the account with a masked personal token', () => {
	assert.equal(credential.properties[0].typeOptions.password, true);
	assert.equal(
		credential.authenticate.properties.headers.Authorization,
		'=Bearer {{$credentials.token}}',
	);
	assert.deepEqual(credential.test.request, { baseURL: base, url: '/me', method: 'GET' });
});

test('each niche links back to its input and Get Video escapes its ID', async () => {
	const { execute } = runtime(async (name, { method, url }) => {
		assert.equal(name, 'korpiApi');
		assert.equal(method, 'GET');
		if (url === base + '/niches') return [{ id: 'a' }, { id: 'b' }];
		assert.equal(url, base + '/videos/a%2Fb%3F');
		return { id: 'a/b?', status: 'queued' };
	});
	const [rows] = await execute([
		{ operation: 'listNiches' },
		{ operation: 'getVideo', videoId: 'a/b?' },
	]);
	assert.deepEqual(
		rows.map(({ json, pairedItem }) => [json.id, pairedItem.item]),
		[
			['a', 0],
			['b', 0],
			['a/b?', 1],
		],
	);
});

test('create sends only clip fields and requires explicit credit consent', async () => {
	const bodies = [];
	const { execute } = runtime(async (_, { method, url, body }) => {
		assert.equal(method, 'POST');
		assert.equal(url, base + '/videos');
		bodies.push(body);
		return { id: 'x', status: 'queued' };
	});
	await execute([
		clip,
		{ ...clip, durationSeconds: 8, additionalFields: { confirmIncludedCredits: 'false' } },
		{
			...clip,
			durationSeconds: 10,
			additionalFields: { requestId: ' retry-1 ', confirmIncludedCredits: true },
		},
	]);
	assert.deepEqual(bodies, [
		{ prompt: 'Sunlit trees', durationSeconds: 6 },
		{ prompt: 'Sunlit trees', durationSeconds: 8 },
		{
			prompt: 'Sunlit trees',
			durationSeconds: 10,
			requestId: 'retry-1',
			confirmIncludedCredits: true,
		},
	]);
});

test('invalid inputs stop before HTTP and continue-on-fail links errors to items', async () => {
	let calls = 0;
	const { execute } = runtime(async () => {
		calls++;
		throw new Error('No allowance');
	});
	const [rows] = await execute(
		[
			{ ...clip, prompt: ' ' },
			{ ...clip, durationSeconds: 7 },
			{ operation: 'getVideo', videoId: '..' },
			clip,
		],
		true,
	);
	assert.equal(calls, 1);
	assert(rows.every((row, i) => row.json.error && row.pairedItem.item === i));
	await assert.rejects(execute([clip]));
});

test('poll skips history, isolates manual tests and emits tied completions once, oldest first', async () => {
	const finishedAt = '2026-12-29T14:00:00Z';
	let ids = ['old'];
	const { poll } = runtime(async (_, { url }) => {
		assert.equal(url, base + '/videos/finished');
		return ids.map((id) => ({ id, finishedAt }));
	});
	assert.equal(await poll(), null);
	ids = ['b', 'a', 'a', 'old'];
	assert.equal((await poll('manual'))[0][0].json.id, 'b');
	assert.deepEqual(
		(await poll())[0].map((item) => item.json.id),
		['a', 'b'],
	);
	assert.equal(await poll(), null);
});

test('an empty first poll still arms the trigger', async () => {
	let videos = [];
	const { poll } = runtime(async () => videos);
	assert.equal(await poll(), null);
	videos = [{ id: 'first' }];
	assert.equal((await poll())[0][0].json.id, 'first');
});
