# Release & Build Checkliste (Vibe-Familie)

## 1. Vor dem Build

- Arbeitsbaum prüfen: `git status --short` (nur bewusstes/Untracked lassen).
- `node scripts/check-workspace-freshness.mjs`
- Version setzen:
  - `package.json` → `version`
  - `flavors/versions.json` → jeweilige Flavor-Version (TwinVibe läuft inzwischen in der 1.10-Linie mit)
  - `README.md` → Changelog-Eintrag
  - Bei DeepVibe zusätzlich Winget-Manifeste (`packaging/winget/`): Version, `ReleaseDate`,
    Installer-URL und SHA256 erst **nach** dem Release; Schema aktuell `1.28.0`.
- Tests/Checks:
  - `pnpm typecheck`
  - `pnpm lint`
  - `pnpm --dir apps/zcode-cli/packages/adapters test`
  - `pnpm --dir apps/zcode-cli/packages/cli typecheck`

## 2. Icons & Branding (Source of Truth)

**Wichtig:** `packages/desktop/src/renderer/public/startup-logo.png` wird beim Build aus den
Brand-Assets überschrieben. Nicht als Quelle bearbeiten; nach lokalen Builds ggf. auf HEAD
zurücksetzen (`git show HEAD:packages/desktop/src/renderer/public/startup-logo.png > ...`).

### App-/Installer-Icons

Master jeweils `1024x1024.png` in:

| Flavor | Icon-Set | App-/Installer-Dateien |
| --- | --- | --- |
| DeepVibe | `packages/desktop/build/icons/` | `icon.png`, `icon_installer.png`, `icon_windows.png`, `icon.ico`, `icon_installer.ico`, `icon.icns`, `icon_installer.icns` |
| KimiVibe | `packages/desktop/build/kimi-icons/` | `icon_kimi*` |
| LamaVibe | `packages/desktop/build/lama-icons/` | `icon_lama*` |
| KlausVibe | `packages/desktop/build/klaus-icons/` | `icon_klaus*` |
| MiniVibe | `packages/desktop/build/mini-icons/` | `icon_mini*` |
| TwinVibe | `packages/desktop/build/twin-icons/` | `icon_twin*` |

Aus der 1024er-Vorlage erzeugen: Größen 16/24/32/48/64/128/256/512/1024, `icon.iconset`
(16–512 + @2x), PNGs, **ICO mit 7 Größen inkl. 256×256** und **ICNS bis 1024**.
Symbol nicht zusätzlich verkleinern/paddieren – die 1024er-Vorlage bestimmt die Füllung.

Zusätzlich für DeepVibe: `packaging/aur/deepvibe.png`, `packaging/snap/gui/deepvibe.png`.

### In-App: Sidebar, Empty-State, About, Startup

Quellen in `packages/ui/src/assets/` bzw. `packages/ui/src/assets/brand/`:

| Flavor | Sidebar/App-Logo | Empty-State/About/Startup |
| --- | --- | --- |
| DeepVibe | `brand/deepvibe-logo.png` | `brand/deepseek-whale-white.png` (dunkel), `brand/deepseek-whale-black.png` (hell), Startup: `brand/deepvibe-startup.png` |
| KimiVibe | `moonshot_white.png` | `moonshot_white.png` (dunkel), `moonshot_black.png` (hell) |
| LamaVibe | `Ollama.png` | `Ollama.png` |
| KlausVibe | `Claude-mark.png` | `Claude.png` |
| MiniVibe | `MiniMax.png` | `MiniMax.png`, Startup/Empty: `MiniMax-splash.png` |
| TwinVibe | `brand/twin-button.png` | `brand/twin-logo.png` (auch Startup) |

Provider-Icons: `packages/ui/src/assets/provider-icons/` (z. B. `model-provider-gemini.webp`).

Hinweise:
- Krita-Backups (`*.png~`, `*.kra`) nicht in `packages/desktop/build/` liegen lassen; Builds räumen
  `*.png~` weg bzw. man muss sie separat sichern.
- `startup-logo.png` im Build-Output (`packages/desktop/out/renderer/`) mit der Brand-Quelle
  vergleichen; im AppImage steckt es in `resources/app.asar`.
- Installierte Launcher-Icons (`~/.local/share/icons/hicolor/...`) nach dem lokalen Update
  ebenfalls aktualisieren.

## 3. Linux-Build

Immer aus `ZCode/`:

```bash
# DeepVibe
ZCODE_ENV=production ZCODE_APP_VERSION=1.10.0 \
  pnpm bundle:desktop -- --os linux --arch x64

# Flavors
ZCODE_ENV=production ZCODE_APP_VERSION=1.10.0 ZCODE_KIMI_IDENTITY=1  pnpm bundle:desktop -- --os linux --arch x64
ZCODE_ENV=production ZCODE_APP_VERSION=1.10.0 ZCODE_LAMA_IDENTITY=1  pnpm bundle:desktop -- --os linux --arch x64
ZCODE_ENV=production ZCODE_APP_VERSION=1.10.0 ZCODE_KLAUS_IDENTITY=1 pnpm bundle:desktop -- --os linux --arch x64
ZCODE_ENV=production ZCODE_APP_VERSION=1.10.0 ZCODE_MINI_IDENTITY=1  pnpm bundle:desktop -- --os linux --arch x64
ZCODE_ENV=production ZCODE_APP_VERSION=1.10.0 ZCODE_TWIN_IDENTITY=1  pnpm bundle:desktop -- --os linux --arch x64
```

Ausgabe in `packages/desktop/dist/` (AppImage, `.deb`, `.rpm`, `.pkg.tar.zst`).
Voraussetzungen lokal: `libxcrypt-compat`, `rpm-tools`, `fakeroot` (sonst fehlen `.deb`/`.rpm`).
Nach dem Build `packages/desktop/src/renderer/public/startup-logo.png` wieder auf HEAD setzen, wenn
sie nicht ohnehin unverändert ist.

## 4. Lokale Installation testen

- AppImage nach `~/.local/bin/<Product>-<version>-linux-x86_64.AppImage` kopieren (atomar: erst
  `.tmp`, dann `mv`), `chmod +x`.
- Desktop-Dateien unter `~/.local/share/applications/` auf die neue AppImage-Version zeigen lassen.
- Icons nach `~/.local/share/icons/hicolor/{256x256,512x512}/apps/` kopieren, ggf.
  `gtk-update-icon-cache -f -t ~/.local/share/icons/hicolor`.
- Alte App **komplett** beenden (auch Tray/Hintergrundprozess; mit `ps -ef | grep -i <app>` prüfen),
  sonst läuft der alte Inode/Build weiter.
- Für Tests mit Datenkopie:
  ```bash
  mkdir -p /tmp/kilo/relink-dev/home
  cp -a ~/.deepvibe /tmp/kilo/relink-dev/home/
  HOME=/tmp/kilo/relink-dev/home ZCODE_DATA_BASE_DIR=/tmp/kilo/relink-dev/home pnpm dev:desktop
  ```
  (`HOME` wird zusätzlich gebraucht, weil der CLI-Session-Pfad `~/...` nutzt.)

## 5. Smoke-Tests

- Splash/Sidebar/Empty-State/Launcher-Icon zeigen die neuen Marken.
- Fonts/Emoji-Picker, Sprache/Zahnrad-Menüs, Settings.
- Workspace-Relink (Menü → Arbeitsverzeichnis ändern), Sessions/Tasks/Gruppen erhalten.
- TwinVibe/Gemini: Chat + Tool-Call + Folge-Tool-Call (thought_signature) + Context-Kringel/`/compact`.
- Keine Regression in Logs (`~/.deepvibe/cli/log/zcode-YYYY-MM-DD.jsonl`).

## 6. Git, Flavor-Repos, GitHub-Release

1. Gitea: `git push origin main`.
2. DeepVibe GitHub: `git push github main`, Tag `v<version>` (löst macOS/Windows-Build aus).
3. Flavors (Kimi/Lama/Klaus/Mini/Twin) in separaten Repos:
   - `git fetch <flavor>`; Branch auf `<flavor>/main`; `git merge main`.
   - Konflikte: eigenes Flavor-`README.md`, `startup-logo.png`/Brand-Assets und Workflow behalten;
     `packaging/` entfernen (DeepVibe-only).
   - Push `<flavor> main`; Tag `<flavor>vibe-v<version>` pushen.
4. CI-Runs prüfen (`gh run list`), Release-Assets (exe/dmg) abwarten.
5. Linux-Assets (AppImage/.deb/.rpm/.pkg.tar.zst) zu den Releases hochladen; große Uploads ggf.
   einzeln mit `gh release upload --clobber` (Timeouts möglich).
6. TwinVibe: GitHub-Repo `deepvibe-eu/TwinVibe` muss ggf. zuerst angelegt/als Remote ergänzt werden.

## 7. Danach

- Winget-Manifeste (`packaging/winget/`) auf neue Version/URL/SHA aktualisieren und PR öffnen
  (Schema aktuell 1.28.0; `PrivacyUrl` bleibt).
- Microsoft-Store-Einreichung (Partner Center): Namen reserviert, Package aktualisieren,
  Zertifizierungshinweise/Systemanforderungen prüfen, Generative-AI-Disclosure beachten.
- TODO/Status-Notizen aktualisieren.
