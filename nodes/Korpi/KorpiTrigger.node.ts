import type {
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { request } from './request';

export class KorpiTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Korpi Trigger',
		name: 'korpiTrigger',
		icon: { light: 'file:korpi.svg', dark: 'file:korpi.dark.svg' },
		group: ['trigger'],
		version: 1,
		description: 'Start a workflow when a Korpi niche video or short clip finishes successfully',
		defaults: { name: 'Korpi Trigger' },
		polling: true,
		subtitle: '={{$parameter["event"]}}',
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'korpiApi', required: true }],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Video Finished', value: 'videoFinished' }],
				default: 'videoFinished',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const videos = await request.call(this, '/videos/finished');
		if (this.getMode() === 'manual') {
			return videos.length ? [[{ json: videos[0] }]] : null;
		}

		const state = this.getWorkflowStaticData('node');
		const previous = state.ids as string[] | undefined;
		const seen = new Set(previous);
		const events: INodeExecutionData[] = [];
		for (const video of videos) {
			const id = video.id as string;
			if (previous && !seen.has(id)) events.push({ json: video });
			seen.add(id);
		}
		state.ids = videos.map((video) => video.id);
		return events.length ? [events.reverse()] : null;
	}
}
