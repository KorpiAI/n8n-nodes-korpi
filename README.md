# n8n-nodes-korpi

Create short clips in [Korpi](https://korpi.ai), check their progress and start an [n8n](https://n8n.io) workflow when videos finish.

## Installation

On self-hosted n8n, open **Settings → Community Nodes → Install**, enter `n8n-nodes-korpi`, review the permissions and select **Install**. See the [n8n installation guide](https://docs.n8n.io/integrations/community-nodes/installation-and-management/). On n8n Cloud, installation depends on verified node availability.

## Credentials

Sign in to the Korpi web app and create a personal token in [Account → Connections](https://korpi.ai/account#connections). Add a **Korpi API** credential in n8n and paste the token into **Personal Token** without the Bearer prefix. The credential test checks your account. The token needs the `video:generate` permission. Web app usage and credits apply.

## Operations

- **List Niches** returns one item per multi-scene format with its ID, name and description. Use these for discovery.
- **Create Video** queues a standalone 6, 8 or 10 second clip from a prompt and returns its ID, status and progress. It uses the included allowance. Under **Additional Fields**, set a unique **Request ID** per clip and reuse it on retries. **Use Credits If Needed** is off by default. Turn it on to allow a charge when the allowance runs out. A 6 or 8 second clip costs 12 credits and a 10 second clip costs 18 credits.
- **Get Video** looks up the ID from Create Video. Check `status`, `progress`, `videoUrl`, `finishedAt` and `error` as available.
- **Korpi Trigger → Video Finished** polls the account for newly finished videos. The first active poll records existing videos. Later polls return new items in chronological order. A manual test previews the latest result. Poll frequently enough to catch new videos while they are still in the recent results.

## Example workflows

1. **Manual Trigger → Korpi (Create Video) → Wait → Korpi (Get Video)**. Enter “A paper boat drifting through rain puddles at sunset”, select 6 seconds, wait one minute and set Video ID to `{{ $json.id }}`. Check the result and wait again if the video is still processing.
2. **Korpi Trigger (Video Finished) → If → HTTP Request**. Poll every minute. When `{{ $json.videoUrl }}` exists, download it with GET and the File response format. Route failures to a notification using `{{ $json.error }}`.

## Development

Use Node.js 24. Run `npm install --ignore-scripts --no-package-lock`, `npm run lint`, and `npm test`. Run `npm run dev` to try the nodes locally. The tests use simulated responses.

The optional `npm run smoke` command uses `KORPI_TOKEN` from your environment and creates one real 6 second clip on the production account. It authorizes spending 12 credits if needed. Set `KORPI_PROMPT` or `KORPI_REQUEST_ID` to override the sample prompt or generated request ID.

## Resources

[Korpi](https://korpi.ai) · [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/) · [Support](mailto:contact@korpi.ai) · [MIT license](LICENSE)
