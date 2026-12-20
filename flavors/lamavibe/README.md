# LamaVibe

<div align="center">
  <img src="packages/desktop/build/README-images/LamaVibe_ru.png" alt="LamaVibe screenshot" width="auto" />
</div>

<p align="center">
  <a href="https://deepvibe.eu/lamavibe">lamavibe.eu</a>
</p>

LamaVibe is the **Ollama build** of the *Vibe* family — an independent, local-first app built on the open-source ZCode engine (Apache-2.0), focused on a single provider: **Ollama (local models)**. It began as a fork of ZCode and has since grown into its own focused workspace: one model, one workspace, a partner — not an agent.

The *Vibe* family ships one focused app per provider — DeepVibe (DeepSeek), KimiVibe (Kimi), LamaVibe (Ollama), KlausVibe (Claude), MiniVibe (MiniMax) and TwinVibe (Gemini) — each with its own persona, data directory, session database and workflow. The apps live **alongside** ZCode: ZCode for the multi-provider workflow, the Vibe apps for one model, one workspace, one partner.

## Highlights

- **Own identity and data:** separate persona, data directory and session database per Vibe app — no shared chats, tasks or credentials with sibling apps.
- **Move without losing history:** relink a workspace folder or move a single task between projects; sessions, tasks, groups, automations, archive state and project memory stay intact.
- **Archive view:** archive tasks and restore them from the Archive view.
- **Automation-friendly:** scheduled tasks created without a target thread bind to their first thread and reuse it.
- **Polished UI:** bundled Ubuntu, JetBrains Mono, Noto CJK and Noto Color Emoji fonts; composer emoji picker (`Shift+Alt+E`); six UI languages.

## Downloads

Installers for macOS, Windows and Linux are published under [Releases](../../releases). The built-in updater checks this repository.

## Building from source

Requires Git, Node.js **24.14.0** and pnpm **10.33.2** (see `mise.toml`).

```bash
pnpm bootstrap
# run the LamaVibe flavor in dev
pnpm dev:desktop:lama
# package (LamaVibe flavor)
ZCODE_LAMA_IDENTITY=1 pnpm bundle:desktop -- --os linux --arch x64
```

## Using local models

LamaVibe talks to your local [Ollama](https://ollama.com) server at `http://localhost:11434/v1`. The built-in **Ollama (Local)** provider needs **no API key**.

1. Make sure Ollama is running and you have at least one chat model, e.g. `ollama pull qwen2.5-coder:7b`.
2. Open **Settings → Model providers → Ollama (Local) → Add model**.
3. Click **Load models** to list the models installed on your machine and pick one (or type the model ID).
4. Keep the API format at **OpenAI-compatible (chat completions)**.

**Tool calls:** Under *Advanced → Capabilities* you will find a **Tool calls** switch. It is **off by default for local providers**, because most local models either do not support function calling or expose it differently. Only switch it on if your model really supports Ollama tool calls — otherwise Ollama rejects the request with HTTP 400 `does not support tools`. For plain chat, leave it off.

**Embedding models** such as `nomic-embed-*` are meant for memory and semantic search (embeddings), not for chatting — pick a chat model for a thread.

## License & attribution

Built on ZCode (Apache-2.0); the license and NOTICE are preserved. LamaVibe is an independent project and is not affiliated with ZCode/Z.ai or Ollama. Ollama is a trademark of its owner; the logo is used with the operator's permission.
