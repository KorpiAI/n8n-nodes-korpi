const { KorpiApi } = require('../dist/credentials/KorpiApi.credentials');
const { Korpi } = require('../dist/nodes/Korpi/Korpi.node');
const { KorpiTrigger } = require('../dist/nodes/Korpi/KorpiTrigger.node');

const credential = new KorpiApi();

function runtime(httpRequestWithAuthentication, state = {}) {
	const node = new Korpi();
	const trigger = new KorpiTrigger();
	const context = {
		helpers: { httpRequestWithAuthentication },
		getNode: () => ({ name: 'Korpi', type: 'n8n-nodes-korpi.korpi', typeVersion: 2 }),
	};
	return {
		description: node.description,
		loadNiches: () => node.methods.loadOptions.getNiches.call(context),
		execute: (params, continueOnFail = false) =>
			node.execute.call({
				...context,
				getInputData: () => params,
				getNodeParameter: (key, i, fallback) => params[i][key] ?? fallback,
				continueOnFail: () => continueOnFail,
			}),
		poll: (mode = 'trigger') =>
			trigger.poll.call({
				...context,
				getWorkflowStaticData: () => state,
				getMode: () => mode,
			}),
	};
}

module.exports = { credential, runtime };
