import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { request } from './request';

const operation: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	options: [
		{
			name: 'Create Multi-Scene Video',
			value: 'createNicheVideo',
			action: 'Create a full video',
			description: 'Queue a video from a topic in your chosen niche, targeting 30 seconds',
		},
		{
			name: 'Create Short Clip',
			value: 'createVideo',
			action: 'Create a short clip',
			description: 'Queue a standalone video clip using your included generation allowance',
		},
		{
			name: 'Get Video',
			value: 'getVideo',
			action: 'Get a video',
			description: 'Get the status, progress, and result of a video by ID',
		},
		{
			name: 'List Niches',
			value: 'listNiches',
			action: 'List niches',
			description: 'Get available niches and their credit costs for Create Multi-Scene Video',
		},
	],
	default: 'createNicheVideo',
};

export class Korpi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Korpi',
		name: 'korpi',
		icon: { light: 'file:korpi.svg', dark: 'file:korpi.dark.svg' },
		group: ['transform'],
		usableAsTool: true,
		version: [1, 2],
		subtitle: '={{$parameter["operation"]}}',
		description: 'Create and track full niche videos or short clips in Korpi',
		defaults: { name: 'Korpi' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'korpiApi', required: true }],
		properties: [
			{ ...operation, displayOptions: { show: { '@version': [2] } } },
			{ ...operation, displayOptions: { show: { '@version': [1] } }, default: 'createVideo' },
			{
				displayName: 'Niche Name or ID',
				name: 'niche',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getNiches' },
				required: true,
				displayOptions: { show: { operation: ['createNicheVideo'] } },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Topic',
				name: 'topic',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				displayOptions: { show: { operation: ['createNicheVideo'] } },
				default: '',
				placeholder: 'Why Iceland has no railway network',
				description: 'What the video should cover, in up to 2,000 characters',
			},
			{
				displayName: 'Use Web App Credits',
				name: 'confirmCredits',
				required: true,
				type: 'boolean',
				noDataExpression: true,
				displayOptions: { show: { operation: ['createNicheVideo'] } },
				default: false,
				description:
					'Whether to authorize the normal Korpi web app credit charge. Cost varies by video. Enable to create a full video. Testing creates a real video.',
			},
			{
				displayName: 'Prompt',
				name: 'prompt',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				displayOptions: { show: { operation: ['createVideo'] } },
				default: '',
				placeholder: 'A paper boat drifting through rain puddles at sunset',
			},
			{
				displayName: 'Duration',
				name: 'durationSeconds',
				required: true,
				type: 'options',
				displayOptions: { show: { operation: ['createVideo'] } },
				options: [
					{ name: '6 Seconds', value: 6 },
					{ name: '8 Seconds', value: 8 },
					{ name: '10 Seconds', value: 10 },
				],
				default: 6,
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				displayOptions: { show: { operation: ['createNicheVideo', 'createVideo'] } },
				default: {},
				options: [
					{
						displayName: 'Request ID',
						name: 'requestId',
						type: 'string',
						default: '',
						description:
							'Use a unique ID of up to 256 characters per video and reuse it only to retry the same inputs',
					},
					{
						displayName: 'Use Credits If Needed',
						name: 'confirmIncludedCredits',
						displayOptions: { show: { '/operation': ['createVideo'] } },
						type: 'boolean',
						default: false,
						description:
							'Whether to spend web app credits if your included allowance runs out. Costs 12 credits for 6 or 8 seconds and 18 credits for 10 seconds.',
					},
				],
			},
			{
				displayName: 'Video ID',
				name: 'videoId',
				type: 'string',
				required: true,
				displayOptions: { show: { operation: ['getVideo'] } },
				default: '',
				description: 'The ID returned by Create Multi-Scene Video or Create Short Clip',
			},
		],
	};

	methods = {
		loadOptions: {
			async getNiches(this: ILoadOptionsFunctions) {
				const niches = await request.call(this, '/niches');
				return niches.map(({ id, name, description, creditCost }) => ({
					name: `${name} (${creditCost})`,
					value: id as string,
					description: description as string,
				}));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const output: INodeExecutionData[] = [];
		const items = this.getInputData();
		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i);
				let results: IDataObject[];
				if (operation === 'listNiches') {
					results = await request.call(this, '/niches', undefined, i);
				} else if (operation === 'getVideo') {
					const id = (this.getNodeParameter('videoId', i) as string).trim();
					if (!id || id === '.' || id === '..' || id === 'finished') {
						throw new NodeOperationError(this.getNode(), 'Enter a valid video ID', {
							itemIndex: i,
						});
					}
					results = await request.call(this, `/videos/${encodeURIComponent(id)}`, undefined, i);
				} else if (operation === 'createNicheVideo' || operation === 'createVideo') {
					const fields = this.getNodeParameter('additionalFields', i, {}) as {
						requestId?: string;
						confirmIncludedCredits?: boolean;
					};
					const requestId = fields.requestId?.trim();
					if (requestId && requestId.length > 256) {
						throw new NodeOperationError(
							this.getNode(),
							'Use a request ID of up to 256 characters',
							{ itemIndex: i },
						);
					}
					let body: IDataObject;
					if (operation === 'createNicheVideo') {
						const niche = (this.getNodeParameter('niche', i, '') as string).trim();
						const topic = (this.getNodeParameter('topic', i, '') as string).trim();
						if (!niche || !topic || topic.length > 2000) {
							throw new NodeOperationError(
								this.getNode(),
								'Choose a niche and enter a topic of 1 to 2,000 characters',
								{ itemIndex: i },
							);
						}
						if (this.getNodeParameter('confirmCredits', i, false) !== true) {
							throw new NodeOperationError(
								this.getNode(),
								'Enable Use Web App Credits to create a full video',
								{ itemIndex: i },
							);
						}
						body = { niche, topic, confirmCredits: true };
					} else {
						const prompt = (this.getNodeParameter('prompt', i) as string).trim();
						const durationSeconds = Number(this.getNodeParameter('durationSeconds', i));
						if (!prompt || ![6, 8, 10].includes(durationSeconds)) {
							throw new NodeOperationError(
								this.getNode(),
								'Enter a prompt and select 6, 8, or 10 seconds',
								{ itemIndex: i },
							);
						}
						body = { prompt, durationSeconds };
						if (fields.confirmIncludedCredits === true) body.confirmIncludedCredits = true;
					}
					if (requestId) body.requestId = requestId;
					results = await request.call(this, '/videos', body, i);
				} else {
					throw new NodeOperationError(this.getNode(), 'Select a Korpi operation', {
						itemIndex: i,
					});
				}
				for (const json of results) output.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
				}
				output.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}
		return [output];
	}
}
