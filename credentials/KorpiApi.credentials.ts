import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class KorpiApi implements ICredentialType {
	name = 'korpiApi';
	displayName = 'Korpi API';
	icon = {
		light: 'file:../nodes/Korpi/korpi.svg',
		dark: 'file:../nodes/Korpi/korpi.dark.svg',
	} as const;
	documentationUrl = 'https://korpi.ai/account#connections';
	properties: INodeProperties[] = [
		{
			displayName: 'Personal Token',
			name: 'token',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'Create a personal token in your Korpi account under Connections',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: { Authorization: '=Bearer {{$credentials.token}}' },
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://backend.korpi.ai/automations/v1',
			url: '/me',
			method: 'GET',
		},
	};
}
