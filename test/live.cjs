const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { credential, runtime } = require('./runtime.cjs');

async function main() {
	const token = process.env.KORPI_TOKEN?.trim();
	assert(token, 'Provide a Korpi personal token in KORPI_TOKEN');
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
	return smoke(send, ...process.argv.slice(2));
}

async function smoke(send, mode, value, requestId, confirmation) {
	const full = mode === '--niche';
	if (
		!value?.trim() ||
		(full
			? !requestId?.trim() || confirmation !== '--confirm-credits'
			: !['--create', '--video'].includes(mode) || requestId)
	) {
		throw new Error(
			'Pass --video <existing-id>, --niche <niche-id> <request-id> --confirm-credits (variable web app credits) or --create <request-id> (6-second clip).',
		);
	}
	const { baseURL, url } = credential.test.request;
	const history = mode === '--video' ? { ids: [] } : {};
	const { poll, execute } = runtime(send, history);
	const me = await send(credential.name, { ...credential.test.request, url: baseURL + url });
	assert(me.id && me.label, 'Expected an account ID and label');
	const [niches] = await execute([{ operation: 'listNiches' }]);
	assert(
		niches.length &&
			niches.every(
				({ json }) =>
					json.id &&
					json.name &&
					typeof json.description === 'string' &&
					typeof json.creditCost === 'string',
			),
	);
	if (full)
		assert(
			niches.some(({ json }) => json.id === value),
			'Choose an available niche ID',
		);
	let id = value;
	if (mode !== '--video') {
		assert.equal(await poll(), null);
		const [[{ json }]] = await execute([
			full
				? {
						operation: 'createNicheVideo',
						niche: value,
						topic: process.env.KORPI_TOPIC || 'Why Iceland has no railway network',
						confirmCredits: true,
						additionalFields: { requestId },
					}
				: {
						operation: 'createVideo',
						prompt:
							process.env.KORPI_PROMPT || 'A paper boat drifting through rain puddles at sunset',
						durationSeconds: 6,
						additionalFields: { requestId: value, confirmIncludedCredits: true },
					},
		]);
		assert(json.id && json.status);
		id = json.id;
		if (json.status === 'succeeded') history.ids = history.ids.filter((seen) => seen !== id);
	}
	const deadline = Date.now() + 30 * 60 * 1000;
	do {
		const [[{ json: current }]] = await execute([{ operation: 'getVideo', videoId: id }]);
		assert.equal(current.id, id);
		assert(current.status && current.progress != null);
		if (current.error || ['failed', 'cancelled', 'canceled'].includes(current.status))
			throw new Error(`Video ${id} failed`);
		if (current.videoUrl) {
			const [events = []] = (await poll()) || [];
			const event = events.find(({ json }) => json.id === id);
			if (event) {
				assert(Number.isFinite(Date.parse(event.json.finishedAt)));
				assert.equal(event.json.videoUrl, current.videoUrl);
				assert.equal(event.json.status, current.status);
				const [again = []] = (await poll()) || [];
				assert(!again.some(({ json }) => json.id === id));
				return {
					authenticated: true,
					niches: niches.length,
					id,
					status: current.status,
					finishedAt: event.json.finishedAt,
					triggerMatched: true,
				};
			}
		}
		await wait(10000);
	} while (Date.now() < deadline);
	throw new Error(`No matching finished video for ${id} after 30 minutes.`);
}

if (require.main === module) {
	main()
		.then(console.log)
		.catch((error) => {
			console.error(error.message);
			process.exitCode = 1;
		});
}

module.exports = smoke;
