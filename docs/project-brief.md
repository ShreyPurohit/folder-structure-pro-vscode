# Folder Structure Pro: project brief

The starting point for anyone, human or AI, working on this repository. Written 26 December 2026 at commit `d5c0b66` (extension 0.3.0, CLI 0.2.0) from the source code. Update it when the behaviour changes.

## 1. Product

Folder Structure Pro turns a folder into text or JSON, and turns text or JSON back into folders and **empty** files. It never copies file contents.

| Product       | Published as                                                     | Runs in                                  |
| ------------- | ---------------------------------------------------------------- | ---------------------------------------- |
| IDE extension | `iamshreydxv.copy-folder-structure`, VS Marketplace and Open VSX | VS Code `^1.74.0` and compatible editors |
| CLI           | `folder-structure-pro` on npm                                    | Node.js `>=22.14.0`, also through `npx`  |

**Principle:** make it simpler and more reliable, not bigger. New abstractions, dependencies and features need a clear reason.

## 2. Repository

A pnpm workspace. The extension is the root package; the other two are in `packages/`.

```
src/                    Extension
  commands/             One file per command
  services/             Settings and calls into core
  adapters/             vscode.workspace.fs adapter
  ui/                   Create panel: HTML, CSS and script as strings
  whatsNew.ts           One-time CLI announcement; What's New opens the changelog
packages/core/src/      Shared logic; no VS Code or Node APIs
  traversal.ts          Folder to structure, with filters
  formatters.ts         Structure to text or JSON
  parser.ts, json.ts    Text or JSON to structure
  structureInput.ts     Entry point for user input: format detection, line numbers
  creation.ts           Plan, execute, roll back
  filesystem.ts         The interface both adapters implement
packages/cli/src/       CLI
  arguments.ts          Flags and help text
  cli.ts                Direct commands and the interactive flow
  presentation.ts       Prompts (@clack/prompts)
  adapters/             File system, clipboard, editor, stdin, terminal detection
```

Tests sit in `test/` and `packages/*/test/`. CLI diagrams are in [cli-flows.md](./cli-flows.md) and are updated by hand.

```mermaid
flowchart LR
    EXT["Extension: src/"] --> CORE["@folder-structure-pro/core"]
    CLI["CLI: packages/cli"] --> CORE
    EXT --> VFS["VS Code adapter"]
    CLI --> NFS["Node adapter"]
    VFS -. implements .-> IFACE["FolderStructureFileSystem"]
    NFS -. implements .-> IFACE
    CORE --> IFACE
```

Core is private and never published. esbuild bundles it into both products.

## 3. How data flows

- **Copy or export:** folder → `traverseFolderStructure` → `FolderStructure` → `formatPlainText` or `formatJson` → clipboard, file or stdout.
- **Create:** text → `parseStructureInput` → `planStructureCreation` (checks names, finds conflicts, writes nothing) → user decision → `executeStructureCreation`.

**The structure format.** A folder is an object. A file is a key without its extension, whose value is the extension, a list of extensions, or `null`:

```json
{ "app": { "index": ["ts", "css"], "Dockerfile": null, "README": "md" } }
```

`"file"` also means "no extension", so a name that really ends in `.file` is stored whole. If a folder and a file share a name, the file is stored whole: `"app.json": null`. Users save this JSON, so changing it is a breaking change.

## 4. Extension

| Command                                      | ID                                                    | Notes                                             |
| -------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------- |
| Copy Folder Structure As → Plain Text / JSON | `extension.copyFolderStructureAsPlainText`, `…AsJson` | Explorer menu                                     |
| Create Folder Structure                      | `extension.createProjectFromStructure`                | Clicked folder (or a picker), then a live preview |
| Copy File Name                               | `extension.copyFileName`                              | Local files only                                  |
| Copy Line Path                               | `extension.copyLinePath`                              | `path:line`; no default shortcut                  |
| What's New                                   | `extension.showWhatsNew`                              | Command Palette                                   |

| Setting (`folderStructure.…`) | Default              | Effect                                      |
| ----------------------------- | -------------------- | ------------------------------------------- |
| `outputFormat`                | `Plain Text Format`  | Initial format in the **Create** panel only |
| `ignorePatterns`              | `node_modules`, `.*` | Patterns skipped when copying               |
| `respectGitignore`            | `true`               | Apply `.gitignore`, repository root down    |
| `copyLine.includeColumn`      | `false`              | Append `:column`                            |
| `copyLine.useAbsolutePath`    | `false`              | Copy the absolute path                      |

The panel only displays and sends messages. Validation and creation happen in the extension, which reads the text again on submit. Treat every panel message and every workspace setting as untrusted.

The extension loads when one of its commands runs. The first time ever, it also shows the CLI announcement.

## 5. CLI

| Command                           | Purpose                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------- |
| _(none)_                          | Interactive menu; needs a terminal                                              |
| `copy [dir]`                      | Copy to the clipboard                                                           |
| `export [dir] --output <file\|->` | Save or print. Existing files need `--force`                                    |
| `create <file\|->`                | Create in an existing folder. `--on-conflict fail` (default), `skip`, `replace` |

- `copy` and `export` also take `--format`, `--depth`, `--exclude`, `--hidden` and `--no-gitignore`.
- `create` accepts `--yes` for older scripts; it does nothing.
- **Exit codes:** 0 success or cancelled, 1 failed, 2 wrong usage.
- **Output:** structure data goes to stdout, everything else to stderr.
- **Clipboard:** system tools are used locally. Over SSH the text goes through the terminal (OSC 52), which cannot be confirmed, so the CLI says "Sent" rather than "Copied". GNOME-style terminals ignore this and are detected.

## 6. Decisions to respect

| Decision                                                                                      | Reason                                                                            |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Core uses no Node or VS Code API                                                              | One set of rules for both products                                                |
| Creation is all or nothing                                                                    | A half-created project is worse than an error                                     |
| Rollback never deletes recursively                                                            | Files added by someone else must survive                                          |
| Names must be valid on Windows, macOS and Linux                                               | The same structure should work everywhere. Also blocks `..`, separators and `CON` |
| `replace` empties the file and keeps a backup until the run succeeds                          | The extension then moves the backup to the trash; the CLI deletes it              |
| Symlinks are listed but not followed, except a chosen scan root; destinations cannot be links | Avoids loops and writing outside the chosen folder                                |
| The extension keeps URIs and avoids `fsPath` for file access                                  | Needed for remote and virtual workspaces                                          |
| The CLI has no runtime dependencies                                                           | Fast `npx`, small supply chain                                                    |

## 7. Dependencies

| Package                                      | Purpose                                                     |
| -------------------------------------------- | ----------------------------------------------------------- |
| `ignore`                                     | `.gitignore` matching; bundled into both products           |
| `@clack/prompts`                             | CLI prompts; bundled, although listed under devDependencies |
| `esbuild`, `typescript`                      | Bundling and type checks                                    |
| `vitest`, `@vitest/coverage-v8`              | Tests                                                       |
| `eslint`, `@typescript-eslint/*`, `prettier` | Lint and formatting                                         |
| `@vscode/test-electron`                      | Runs `test/vscode/` in a real VS Code                       |

Run `pnpm audit` without `--prod`, because bundled packages are listed as devDependencies.

## 8. Development

Use **pnpm 12.21.0**; npm is not supported for installing.

```bash
pnpm install --frozen-lockfile
pnpm run compile          # types, lint, build
pnpm run check-types:test
pnpm test                 # extension, core, then CLI
pnpm run format:check
pnpm run test:vscode      # the built extension in a real VS Code, downloaded on the first run
```

- Core must be built before the others can use it. The scripts above do that.
- The CLI tests build `packages/cli/.release` and install it into a temporary project.
- On Windows, run the CLI tests from PowerShell. Git Bash's `tar` breaks the packaging test.
- `.gitattributes` keeps text files at LF. A Windows checkout made before it was added can still hold CRLF files, which `format:check` reports; check those files out again.
- The Vitest extension tests use a mock of VS Code (`test/__mocks__/vscode.ts`); `test/vscode/` runs a short suite in a real one. For changes to settings, links, trash or remote behaviour, also check in a real editor with **Run Extension** (F5).

## 9. CI and releases

| Workflow          | Trigger                                     | What it does                                                                                                       |
| ----------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `ci.yml`          | Pull requests, `main`, and before a release | Checks; tests on three systems with Node 24; real VS Code 1.74 and latest; CLI tests on Node 22.14; coverage; VSIX |
| `release.yml`     | `v*` tag or manual                          | Runs `ci.yml`, builds the VSIX and creates a GitHub release. The tag must match the package version                |
| `publish.yml`     | Manual, `main` or a `v*` tag                | Runs `ci.yml`, then publishes the VSIX to both marketplaces (`VSCE_PAT`, `OVSX_PAT`)                               |
| `publish-npm.yml` | Manual, `main` only                         | Tests, then **stages** the CLI on npm. Dry run by default. Staged versions need approval on npm                    |

The extension and CLI have separate versions and changelogs. `v*` tags belong to the extension. Microsoft retires the kind of token `VSCE_PAT` holds on 2027-01-27; Trusted Publishing replaces it.

## 10. Known limits

- `.gitignore` files are read from the repository root down to the scanned folder, not below it (`packages/core/src/gitignore.ts`).
- Plain text comes from this tool, from `tree` (Linux, macOS, Windows) or from hand-written trees (`packages/core/src/parser.ts`). A folder without `/` is recognised by the entries below it, so an empty one is read as a file.
- In plain text, ` #` and ` //` start a comment, so `notes #1.md` is read as `notes`.
- Remote workspaces: Copy Line Path falls back to a relative path when absolute paths are enabled.
- vscode.dev is not supported; there is no browser build.
- Rollback cannot survive a forced kill or power loss. Backups are named `.<name>.<random>[.backup].folder-structure-pro`.
- Creation makes several file system calls per file, so large structures are slow, especially over a network.

## 11. Before you change something

- **Parser or JSON rules:** both products change. Test in core, and test that copied output can be created again.
- **Creation or rollback:** do not weaken the rollback tests to make a change pass.
- **A new file system operation:** add it to the interface and both adapters.
- **Flags, prompts or messages:** update the help text, the CLI README and `cli-flows.md`.
- **Commands, settings or menus:** they live in `package.json`. Renaming an ID breaks users' shortcuts and settings.
- **User-visible changes:** add an entry to the matching changelog.
