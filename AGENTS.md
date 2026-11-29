## App architecture
- Keep ledger calculations and Hinglish parsing in pure browser-safe modules; this makes voice, demo chips, and keyboard commands share one testable flow.
- Native speech input is owned by a dedicated hook that aborts recognition before speech synthesis and resumes only after the spoken reply ends; the microphone must never record its own replies.
- Store the versioned ledger only after explicit confirmation, with sample initialization and reset as the only exceptions; drafts never mutate persisted transactions.
- Keep presentation panels separate from the main screen’s command controller; customer selection, draft editing, and summaries must use the same ledger state.
- Render active voice flows inline in the desktop voice station and in an accessible dialog on mobile; keep the dock out of document flow only with reserved bottom clearance.
- Keep settings and demo phrases in on-demand dialogs, and own mute/speaking state in the speech hook; UI changes must not change the versioned ledger storage key or parser contracts.
