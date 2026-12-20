# MiniVibe

<div align="center">
  <img src="packages/desktop/build/README-images/MiniVibe.png" alt="MiniVibe screenshot" width="auto" />
</div>

<p align="center">
  <a href="https://deepvibe.eu/minivibe">minivibe.eu</a>
</p>

MiniVibe is the **MiniMax build** of the *Vibe* family — an independent, local-first app built on the open-source ZCode engine (Apache-2.0), focused on a single provider: **MiniMax**. It began as a fork of ZCode and has since grown into its own focused workspace: one model, one workspace, a partner — not an agent.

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
# run the MiniVibe flavor in dev
pnpm dev:desktop:mini
# package (MiniVibe flavor)
ZCODE_MINI_IDENTITY=1 pnpm bundle:desktop -- --os linux --arch x64
```

## MiniMax API keys and endpoint

MiniMax uses separate keys/endpoints by region and billing product. If MiniVibe reports
`401 invalid api key`, the key does not match the selected endpoint:

- **International** (`platform.minimax.io`): `https://api.minimax.io/anthropic` — default
  MiniMax template in MiniVibe. Use international M Plan (`sk-cp…`) or pay-as-you-go
  (`sk-ap1…`) keys here.
- **China** (`platform.minimaxi.com`): `https://api.minimaxi.com/anthropic` — select the
  China template or set this Base URL in the provider settings.
- **China M Plan** (`platform.minimax.cn`): `https://api.minimax.cn/anthropic`.

The default template is the international one. Vibe flavor builds use their bundled
provider configuration and disable remote builtin-config refreshes, so upstream releases
cannot overwrite these endpoints.

## License & attribution

Built on ZCode (Apache-2.0); the license and NOTICE are preserved. MiniVibe is an independent project and is not affiliated with ZCode/Z.ai or MiniMax. MiniMax is a trademark of its owner; the logo is used with the operator's permission.
