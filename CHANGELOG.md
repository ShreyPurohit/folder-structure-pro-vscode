# Change Log

## [0.4.0] - 2026-12-26

### Security

- Fixed a script injection in the **Create Folder Structure** panel, in version 0.3.0 and earlier. A workspace you had trusted could set `folderStructure.outputFormat` to a value that ran as a script when you opened the panel. It could change your clipboard and create empty files in the folder chosen in the panel. It could not send data anywhere, and replacing existing files still asked you first. Please update.

### Changed

- **Create Folder Structure** uses the folder you right-clicked, or the folder that contains the file you right-clicked, instead of asking for one. **Change…** in the panel still picks another folder.
- A first line such as `my-app/`, without a tree connector, now becomes the root folder. Before, it was skipped and its contents went directly into the destination. The preview shows the result; remove the line to get the old behavior.
- **Copy Line Path** no longer has a default shortcut, because it replaced **Reopen Closed Editor** (`Ctrl+Shift+T`) and, on Mac, **Color Theme** (`Cmd+K Cmd+T`). To keep using one, assign it to **Copy Line Path** in Keyboard Shortcuts.
- Command Palette names now say what they do, for example **Copy Folder Structure As: Plain Text** instead of **Explorer: Plain Text**.
- **Copy Folder Structure As** appears on folders only.
- The **Create Folder Structure** panel uses the colors and fonts of your VS Code theme, including high contrast, instead of its own. The theme button is gone, and the arrow keys switch between **Plain text** and **JSON**.
- The extension loads when you first use it, instead of every time VS Code starts. The one-time notification about the command-line tool now appears on first use.
- **What's New** opens the changelog in your browser.
- Creating large structures is faster, because each path is checked less often.

### Fixed

- **Create Folder Structure** reads the output of `tree` from Linux, macOS and Windows (`tree /F`, copied from the terminal).
- Lines that cannot be read are always listed. Before, a line without a tree connector was left out without a message, so files could be missing.
- Files whose names end in `.file` or a dot are copied with their full name. Names ending in a dot are refused by **Create**, because Windows does not allow them; before, the dot was removed without a message.
- Comments at the start of a line are accepted in JSON.
- Copying a subfolder follows the `.gitignore` files above it, up to the root of the repository or workspace folder. Before, only a `.gitignore` directly inside the copied folder was read, so `dist` and similar could appear.
- A `!` rule in `.gitignore` no longer brings back what `folderStructure.ignorePatterns` excludes, such as `node_modules`.
- Hidden files can be copied: remove `.*` from `folderStructure.ignorePatterns`. If you already replaced that setting without `.*`, hidden files now appear. `.git` is always left out.
- Linked folders (symbolic links and Windows junctions) can be copied. Links inside a folder are still not followed.
- **Copy File Name** and **Copy Line Path** work with remote files (SSH, WSL, containers).
- Replacing files where there is no Trash, as in remote folders, says so first and no longer leaves hidden copies behind. Choosing **Replace** there deletes the old contents for good.
- Names that cannot be created on every system, such as `a:b.ts`, are reported in the panel while you type, not only after **Create**.
- Double-clicking **Create** no longer starts two runs.
- If a replaced file cannot be restored after a failure, the message says where its original contents are.
- Closing the folder picker is no longer reported as an error.

## [0.3.0] - 2026-11-24

### Added

- A one-time notification introduces the `npx folder-structure-pro` command-line tool, with **What's New** and **Copy command** buttons. It appears once per user; with Settings Sync on, it appears on one machine only.
- **Folder Structure Pro: What's New** command, to open the What's New page again at any time.

### Changed

- The extension now starts after VS Code finishes starting up (`onStartupFinished`), so the notification can appear.
- Redesigned **Create Folder Structure** panel: it shows the destination folder (with **Change…**), lists each line to fix, counts what will be created, offers **Insert example**, supports Ctrl+Enter, and adapts to narrow editor groups. A strip at the bottom introduces the `npx folder-structure-pro` command-line tool.
- **Create Folder Structure** now uses the same engine as the `folder-structure-pro` CLI, so both read and create structures the same way.
- Creation is all or nothing. If a step fails, or you press **Cancel** in the progress notification, everything that run created is removed and replaced files are restored.
- **Replace** now empties only the files that already exist, and moves their old versions to the Trash. Before, it moved whole existing folders to the Trash, including files that were not part of the structure.
- **Create Structure** stays disabled until the structure is valid. A structure with unreadable lines is no longer partly created; the preview lists each problem line instead.
- The `Directory structure:` heading is optional. Before, the first line was always dropped, so a tree pasted without the heading lost its root folder.

### Fixed

- Names that would leave the chosen folder, such as `../` in a JSON structure, are refused before anything is created.
- Files that already exist deeper in the structure are now detected, not only at the top level.

## [0.2.6] - 2026-11-23

### Added

- Standalone CLI package, `folder-structure-pro`, allowing users to copy, export, and create folder structures directly from the command line.
- npm package version badge and CLI installation instructions in the extension README.
- Documentation linking the VS Code extension with its standalone CLI package.

## [0.2.5] - 2026-10-11

### Added

- Inline comment support for both Plain Text and JSON folder structures. Lines annotated with `# ...` or `// ...` (preceded by a space) are silently stripped before parsing, so structures copied from READMEs, AI-generated output, or annotated docs work out of the box.
- Names that legitimately contain `#` (e.g. `C#-project/`, `#changelog`) are unaffected — only a space-prefixed comment marker is stripped.

## [0.2.4] - 2026-09-29

### Fixed

- Preserve directories and sibling files that share a basename (for example, `app/` and `app.json`) in copied folder structures and Plain Text parsing.

## [0.2.3] - 2026-08-03

### Added

- **Copy Folder Structure As...** submenu in the Explorer context menu with **Plain Text** and **JSON** options for one-off format selection.

### Changed

- Removed the standalone **Copy Folder Structure** Explorer menu item; use **Copy Folder Structure As** to pick a format directly.

## [0.2.2] - 2026-04-27

### Added

- Support for multiple files with the same base name and different extensions in both Plain Text and JSON formats (e.g. `package.json` + `package.lock` represented as `"package": ["json", "lock"]`).

### Changed

- Introduced typed folder-structure helpers (`FileLeaf`, `isDirectoryNode`, `isFileLeaf`, `mergeFileExtension`) for safer parsing, validation, formatting, and creation.

### Fixed

- JSON validation now accepts `string[]` file leaves (previously rejected valid multi-extension JSON).
- Plain Text preview formatting for multi-extension entries now renders each file as its own tree line with correct connectors.
- Restored multi-root Plain Text parsing and decorative separator-line tolerance (`│`) without false invalid-line errors.
- JSON creation deduplicates repeated extensions and safely handles extensionless/null file leaves.

## [0.2.1] - 2026-04-27

### Fixed

- Remote SSH/provider compatibility for copy/create structure by keeping filesystem operations Uri-native end-to-end (no early `fsPath` conversion).
- Plain Text multi-root parsing for service-style trees and root-level file entries.
- Plain Text validation handling for decorative separator lines between root blocks.
- Tree formatter root-level connector behavior (`├──` / `└──`) and spacing between root sections.
- JSON structure support for `null` file leaves (e.g. `"Dockerfile": null`) in validation, preview, and creation.

## [0.2.0] - 2025-10-09

### Added

- 📋 **Copy Line Path**: Right-click in the editor to copy `relative/path/to/file:line` (or absolute path if enabled). Optionally include `:column` if enabled in settings.
- 🧩 New setting `includeColumn` to append column number in copied path:line
- 🛣️ New setting `useAbsolutePath` to copy absolute paths instead of workspace

## [0.1.1] - 2025-09-22

### Fixed

- View Example dynamic handling

## [0.1.0] - 2025-09-21

### Added

- Webview preview with live validation
- Replace/Skip/Cancel prompt when target items already exist (uses Trash for Replace)
- Support for JSON file leaves as string file types (e.g., "route": "ts")
- Safer, remote-ready filesystem via `vscode.workspace.fs`
- Tree symbol constants for consistent, readable Unicode output (├──, └──, │)

### Changed

- Plain Text parser is now strict: requires connectors, enforces single root directory, consistent indentation, and ignores the first line as header
- Plain Text creation asks confirmation before proceeding if input is invalid
- Formatter outputs readable tree; JSON output reflects new file-leaf format
- Webview UI modernized (two-column layout, status badge, copy preview, clear input)

### Fixed

- Various encoding issues in tree drawing by using Unicode consistently
- Type-safe configuration access and better error handling

### Previous Versions

- v0.2 Added Banner and Extension Icon
- v0.3 Added Major Support `Create Folder Structure`
- v0.4 Added Feature `Copy File Name`
- v0.5 Changed `Plain Text`
    - GitIngest Format
    - Example Preview
    - Updated Preview Mode
- v0.6 Added ignorePatterns in vscode settings
