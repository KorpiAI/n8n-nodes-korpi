const assert = require('node:assert/strict');
const test = require('node:test');
const { NodeHelpers } = require('n8n-workflow');
const smoke = require('./live.cjs');
const { runtime, credential } = require('./runtime.cjs');

const base = 'https://backend.korpi.ai/automations/v1';
const clip = { operation: 'createVideo', prompt: ' Sunlit trees ', durationSeconds: 6 };

const niche = {
	id: 'map-facts',
	name: 'Map Facts',
	description: 'Facts about one place.',
	creditCost: '5 AI credits',
};
const full = {
	operation: 'createNicheVideo',
	niche: niche.id,
	topic: 'Iceland',
	confirmCredits: true,
};
const result = {
	id: `niche-${'b'.repeat(64)}`,
	niche: niche.id,
	creditCost: niche.creditCost,
	status: 'succeeded',
	progress: 100,
	finishedAt: '2026-12-30T10:45:20Z',
	videoUrl: 'https://storage.korpi.ai/sample_media/map-engine/map-facts/example-20261203-music.mp4',
};

test('credential tests the account with a masked personal token', () => {
	assert.match(credential.properties[0].description, /niche:generate/);
	assert.match(credential.properties[0].description, /video:generate/);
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

test('n8n restores the original clip default for saved nodes and offers full videos on new nodes', async () => {
	const bodies = [];
	const { description, execute } = runtime(async (_, { body }) => {
		bodies.push(body);
		return result;
	});
	const restored = (typeVersion, params) =>
		NodeHelpers.getNodeParameters(
			description.properties,
			params,
			true,
			false,
			{ typeVersion },
			description,
		);
	const params = { additionalFields: { requestId: 'event-1', confirmIncludedCredits: true } };
	const old = restored(1, { ...params, prompt: 'A red boat' });
	const current = restored(2, params);
	assert.equal(old.operation, 'createVideo');
	assert.equal(current.operation, full.operation);
	assert.equal(current.confirmCredits, false);
	assert.deepEqual(current.additionalFields, { requestId: 'event-1' });
	await execute([old]);
	assert.deepEqual(bodies, [
		{
			prompt: 'A red boat',
			durationSeconds: 6,
			requestId: 'event-1',
			confirmIncludedCredits: true,
		},
	]);
});

test('niche options and List Niches use current credit text and preserve catalog IDs', async () => {
	const second = {
		...niche,
		id: 'stick-story',
		name: 'Stick Story',
		creditCost: 'Regular web-app pricing',
	};
	const { description, loadNiches, execute } = runtime(async (name, { method, url }) => {
		assert.equal(name, credential.name);
		assert.equal(method, 'GET');
		assert.equal(url, base + '/niches');
		return [niche, second];
	});
	assert.equal(
		description.properties.find((field) => field.name === 'niche').typeOptions.loadOptionsMethod,
		'getNiches',
	);
	assert.deepEqual(
		await loadNiches(),
		[niche, second].map((row) => ({
			name: `${row.name} (${row.creditCost})`,
			value: row.id,
			description: row.description,
		})),
	);
	const [rows] = await execute([{ operation: 'listNiches' }]);
	assert.deepEqual(
		rows.map((row) => row.json),
		[niche, second],
	);
});

test('full videos accept only topic, niche, consent and an optional request ID', async () => {
	const bodies = [];
	const { execute } = runtime(async (_, { method, url, body }) => {
		assert.equal(method, 'POST');
		assert.equal(url, base + '/videos');
		bodies.push(body);
		return result;
	});
	const requestId = 'a'.repeat(256);
	const topic = 'x'.repeat(2000);
	const [rows] = await execute([
		{ ...clip, ...full, additionalFields: { confirmIncludedCredits: true, requestId: ' ' } },
		{ ...full, topic: ` ${topic} `, additionalFields: { requestId: ` ${requestId} ` } },
	]);
	assert.deepEqual(bodies, [
		{ niche: niche.id, topic: full.topic, confirmCredits: true },
		{ niche: niche.id, topic, confirmCredits: true, requestId },
	]);
	assert(rows.every((row, i) => row.json.niche === niche.id && row.pairedItem.item === i));
});

test('no HTTP request for missing full-video consent or invalid input', async () => {
	let requests = 0;
	const { execute } = runtime(async () => {
		requests++;
	});
	const invalid = [
		...[undefined, false, 'false', 'true', 1].map((confirmCredits) => ({ confirmCredits })),
		{ niche: ' ' },
		{ topic: ' ' },
		{ topic: 'x'.repeat(2001) },
		{ additionalFields: { requestId: 'x'.repeat(257) } },
	];
	const [rows] = await execute(
		invalid.map((fields) => ({
			...full,
			additionalFields: { confirmIncludedCredits: true },
			...fields,
		})),
		true,
	);
	assert.equal(requests, 0);
	assert(rows.every((row, i) => row.json.error && row.pairedItem.item === i));
});

test('smoke runs a full workflow with consent and looks up either kind of existing video without creating it', async () => {
	await assert.rejects(smoke(assert.fail, '--niche', niche.id, 'event1'), /--confirm-credits/);
	const clipResult = {
		id: `submit-${'a'.repeat(64)}`,
		status: result.status,
		progress: 100,
		videoUrl: result.videoUrl,
		finishedAt: result.finishedAt,
	};
	for (const [video, existing, retry] of [
		[result, false],
		[result, true],
		[result, false, true],
		[clipResult, false],
		[clipResult, true],
		[clipResult, false, true],
	]) {
		let created = false;
		let polls = 0;
		async function send(name, { method, url, body }) {
			assert.equal(name, credential.name);
			if (method === 'POST') {
				assert.equal(existing, false);
				assert.equal(created, false);
				assert.equal(url, base + '/videos');
				assert.equal(body.requestId, 'event1');
				if (video.niche) {
					assert.equal(body.niche, niche.id);
					assert(body.topic);
					assert.equal(body.confirmCredits, true);
				} else {
					assert.equal(body.durationSeconds, 6);
					assert(body.prompt);
					assert.equal(body.confirmIncludedCredits, true);
				}
				created = true;
				if (retry) return video;
				return { id: video.id, status: 'queued', progress: 0 };
			}
			assert.equal(method, 'GET');
			if (url === base + '/me') return { id: 'me', label: 'Team' };
			if (url === base + '/niches') return [niche];
			if (url === base + '/videos/finished') {
				polls++;
				return created || existing || retry ? [clipResult, { ...clipResult, id: result.id }] : [];
			}
			assert.equal(url, base + '/videos/' + video.id);
			return video;
		}
		const args = existing
			? ['--video', video.id]
			: video.niche
				? ['--niche', niche.id, 'event1', '--confirm-credits']
				: ['--create', 'event1'];
		assert.deepEqual(await smoke(send, ...args), {
			authenticated: true,
			niches: 1,
			id: video.id,
			status: video.status,
			finishedAt: video.finishedAt,
			triggerMatched: true,
		});
		assert.equal(created, !existing);
		assert.equal(polls, existing ? 2 : 3);
	}
});
