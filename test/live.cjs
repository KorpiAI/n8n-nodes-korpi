const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const { credential, runtime } = require('./runtime.cjs');

async function main() {
	const token = process.env.KORPI_TOKEN?.trim();
	assert(token, 'Provide a Korpi personal token in KORPI_TOKEN');
	const { baseURL, url } = credential.test.request;
	const auth = credential.authenticate.properties.headers.Authorization;
	assert.equal(auth, '=Bearer {{$credentials.token}}');
	async function send(name, request) {
		assert.equal(name, credential.name);
		assert(request.url.startsWith('https://backend.korpi.ai/automations/v1/'));
		const response = await fetch(request.url, {
			method: request.method,
			headers: {
				Authorization: auth.slice(1).replace('{{$credentials.token}}', () => token),
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(request.body),
			redirect: 'error',
			signal: AbortSignal.timeout(30000),
		});
		if (!response.ok)
			throw new Error(
				`Korpi returned HTTP ${response.status} for ${request.method} ${request.url}`,
			);
		return response.json();
	}
	const { poll, execute } = runtime(send);
	const me = await send(credential.name, { ...credential.test.request, url: baseURL + url });
	assert(me.id && me.label, 'Expected an account ID and label');
	const [niches] = await execute([{ operation: 'listNiches' }]);
	assert(
		niches.length &&
			niches.every(({ json }) => json.id && json.name && typeof json.description === 'string'),
	);
	assert.equal(await poll(), null);
	const requestId = process.env.KORPI_REQUEST_ID || randomUUID();
	console.log({ authenticated: true, niches: niches.length, requestId });
	const [[{ json: video }]] = await execute([
		{
			operation: 'createVideo',
			prompt: process.env.KORPI_PROMPT || 'A paper boat drifting through rain puddles at sunset',
			durationSeconds: 6,
			additionalFields: { requestId, confirmIncludedCredits: true },
		},
	]);
	assert(video.id && video.status);
	console.log({ id: video.id, status: video.status });
	for (let attempt = 0; attempt < 90; attempt++) {
		const [[{ json: current }]] = await execute([{ operation: 'getVideo', videoId: video.id }]);
		assert.equal(current.id, video.id);
		assert(current.status && current.progress != null);
		if (current.error) throw new Error(`Video ${video.id} failed`);
		if (current.videoUrl) {
			const [events = []] = (await poll()) || [];
			const event = events.find(({ json }) => json.id === video.id);
			if (event) {
				assert(Number.isFinite(Date.parse(event.json.finishedAt)));
				assert(event.json.videoUrl);
				const [again = []] = (await poll()) || [];
				assert(!again.some(({ json }) => json.id === video.id));
				console.log({
					id: video.id,
					status: current.status,
					videoUrl: current.videoUrl,
					trigger: 'passed',
				});
				return;
			}
		}
		await wait(10000);
	}
	throw new Error(`Video ${video.id} did not produce a finished event within 90 checks`);
}

main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
