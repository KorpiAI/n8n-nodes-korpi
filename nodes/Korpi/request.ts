import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export async function request(
	this: IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions,
	path: string,
	body?: IDataObject,
	itemIndex?: number,
): Promise<IDataObject[]> {
	try {
		const response = await this.helpers.httpRequestWithAuthentication.call(this, 'korpiApi', {
			method: body ? 'POST' : 'GET',
			url: `https://backend.korpi.ai/automations/v1${path}`,
			body,
			json: true,
		});
		return Array.isArray(response) ? response : [response];
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
	}
}
