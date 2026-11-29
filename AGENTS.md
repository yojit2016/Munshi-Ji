<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## App architecture
- Keep ledger calculations and Hinglish parsing in pure browser-safe modules; this makes voice, demo chips, and keyboard commands share one testable flow.
- Native speech input is owned by a dedicated hook that aborts recognition before speech synthesis and resumes only after the spoken reply ends; the microphone must never record its own replies.
- Store the versioned ledger only after explicit confirmation, with sample initialization and reset as the only exceptions; drafts never mutate persisted transactions.
- Keep presentation panels separate from the main screen’s command controller; customer selection, draft editing, and summaries must use the same ledger state.
- Render active voice flows inline in the desktop voice station and in an accessible dialog on mobile; keep the dock out of document flow only with reserved bottom clearance.
- Keep settings and demo phrases in on-demand dialogs, and own mute/speaking state in the speech hook; UI changes must not change the versioned ledger storage key or parser contracts.
