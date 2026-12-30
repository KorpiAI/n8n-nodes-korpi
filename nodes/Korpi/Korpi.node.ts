import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { request } from './request';

export class Korpi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Korpi',
		name: 'korpi',
		icon: { light: 'file:korpi.svg', dark: 'file:korpi.dark.svg' },
		group: ['transform'],
		usableAsTool: true,
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Create and track video clips or browse multi-scene formats in Korpi',
		defaults: { name: 'Korpi' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'korpiApi', required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Create Video',
						value: 'createVideo',
						action: 'Create a video',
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
						description: 'Browse multi-scene video formats for inspiration',
					},
				],
				default: 'createVideo',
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
				displayOptions: { show: { operation: ['createVideo'] } },
				default: {},
				options: [
					{
						displayName: 'Request ID',
						name: 'requestId',
						type: 'string',
						default: '',
						description: 'Use a unique ID per clip and reuse it only to retry the same request',
					},
					{
						displayName: 'Use Credits If Needed',
						name: 'confirmIncludedCredits',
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
				description: 'The ID returned by Create Video',
			},
		],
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
				} else if (operation === 'createVideo') {
					const prompt = (this.getNodeParameter('prompt', i) as string).trim();
					const durationSeconds = Number(this.getNodeParameter('durationSeconds', i));
					const { requestId, confirmIncludedCredits } = this.getNodeParameter(
						'additionalFields',
						i,
						{},
					) as { requestId?: string; confirmIncludedCredits?: boolean };
					if (!prompt || ![6, 8, 10].includes(durationSeconds)) {
						throw new NodeOperationError(
							this.getNode(),
							'Enter a prompt and select 6, 8, or 10 seconds',
							{ itemIndex: i },
						);
					}
					const body: IDataObject = { prompt, durationSeconds };
					if (confirmIncludedCredits === true) body.confirmIncludedCredits = true;
					if (requestId?.trim()) body.requestId = requestId.trim();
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
