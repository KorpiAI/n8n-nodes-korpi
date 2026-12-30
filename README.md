# n8n-nodes-korpi

Turn a topic into a full [Korpi](https://korpi.ai) video in a chosen niche or create a short clip from a prompt. Track progress and start an [n8n](https://n8n.io) workflow when the video finishes.

## Installation

On self-hosted n8n, open **Settings → Community Nodes → Install**, enter `n8n-nodes-korpi`, review the permissions and select **Install**. See the [n8n installation guide](https://docs.n8n.io/integrations/community-nodes/installation-and-management/). On n8n Cloud, installation depends on verified node availability.

## Credentials

Create a personal token in [Account → Connections](https://korpi.ai/account#connections). Add a **Korpi API** credential in n8n and paste only the token into **Personal Token**. The credential test checks your account. A personal token includes `niche:generate` for full videos and `video:generate` for clips. It can access other Korpi tools too. Keep it in the credential and revoke it under Connections when no longer needed.

## Operations

- **Create Multi-Scene Video** turns a topic into a full video with a target length of 30 seconds. Select a niche from the live list or map its ID, then enter a topic of 1 to 2,000 characters. Review the current credit cost and enable **Use Web App Credits** to proceed. Cost varies by video at normal Korpi web app rates. Testing this action in n8n creates a real video.
- **List Niches** returns each available format with its `id`, `name`, `description` and current `creditCost`.
- **Create Short Clip** queues a standalone 6, 8 or 10 second clip from a prompt. Existing **Create Video** workflows still run as clips. If the included allowance runs out, **Additional Fields → Use Credits If Needed** lets you spend 12 credits for 6 or 8 seconds or 18 credits for 10 seconds. This option is off by default.
- **Get Video** looks up either kind of video by its returned `id`. Check `status`, `progress`, `videoUrl`, `finishedAt`, `error`, `niche` and `creditCost` as available.
- **Korpi Trigger → Video Finished** polls for successful videos and clips. The first active poll records existing videos. Later polls return new items in chronological order. A manual test previews the latest result. Use Get Video to check failures and older videos.

For either creation action, set **Additional Fields → Request ID** to a unique value of up to 256 characters per video. Reuse it only when retrying the same inputs. Save the returned video ID for tracking.

## Example workflows

1. **Manual Trigger → Korpi (Create Multi-Scene Video) → Wait → Korpi (Get Video)**. Choose Map Facts if available, enter “Why Iceland has no railway network” and confirm the credit cost. Wait one minute, set Video ID to `{{ $json.id }}` and check the status. Wait again while the job is queued or running.
2. **Korpi Trigger (Video Finished) → HTTP Request**. Activate the trigger before creating videos and poll every minute. Download `{{ $json.videoUrl }}` with GET and the File response format. Match `{{ $json.id }}` to your record.

## Development

Use Node.js 24. Run `npm install --ignore-scripts --no-package-lock`, `npm run lint` and `npm test`. Run `npm run dev` to try the nodes locally. Tests use simulated responses.

For optional production checks, set `KORPI_TOKEN` securely in your environment. Each command checks the account, catalog, video lookup and finished trigger.

- `npm run smoke -- --video <video-id>` checks a recent video or clip without creating anything.
- `npm run smoke -- --niche <niche-id> <request-id> --confirm-credits` creates a full video at the current web app credit cost. Set `KORPI_TOPIC` to change the example topic.
- `npm run smoke -- --create <request-id>` creates a 6 second clip and authorizes 12 credits if needed. Set `KORPI_PROMPT` to change the prompt.

## Resources

[Korpi automation guide and API](https://korpi.ai/integrations/automations) · [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/) · [Support](mailto:contact@korpi.ai) · [MIT license](LICENSE)
