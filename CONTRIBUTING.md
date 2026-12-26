# Contributing to Folder Structure Pro

Thanks for your interest in contributing to Folder Structure Pro. This guide covers reporting issues, local development, and the checks expected before opening a pull request.

## How to Contribute

- **Report bugs**: Open an [issue](https://github.com/ShreyPurohit/folder-structure-pro-vscode/issues) with reproduction steps and your OS, VS Code, and Node.js versions.
- **Suggest features**: Start a [discussion](https://github.com/ShreyPurohit/folder-structure-pro-vscode/discussions) or open an issue describing the use case.
- **Submit code**: Follow the setup and pull request steps below.

## Development Setup

### Required package manager

This repository uses **pnpm 12.21.0** as its only supported package manager. CI runs the test suite on Node.js 24 for Windows, Ubuntu, and macOS, and separately the CLI tests on Ubuntu with Node.js 22.14.0.

Enable Corepack and activate the repository-pinned pnpm version:

```bash
corepack enable
corepack pnpm --version
```

If Corepack is unavailable, install pnpm 12.21.0 using the [official pnpm installation guide](https://pnpm.io/installation).

Use pnpm for all repository dependency and script operations. `npm install` and `npm ci` are not supported for installing this repository's dependencies.

1. **Clone the repository**

    ```bash
    git clone https://github.com/ShreyPurohit/folder-structure-pro-vscode.git
    cd folder-structure-pro-vscode
    ```

2. **Install dependencies**

    Install the exact dependency versions from `pnpm-lock.yaml`:

    ```bash
    pnpm install --frozen-lockfile
    ```

3. **Compile the extension**

    ```bash
    pnpm run compile
    ```

    This runs typechecking and linting, then builds `dist/extension.js`.

4. **Run tests**

    ```bash
    pnpm test
    ```

    Tests use Vitest and are located under `test/`. They replace VS Code with a mock.

    To test the built extension in a real VS Code window (downloaded on the first run):

    ```bash
    pnpm run test:vscode
    ```

    Set `FSP_VSCODE_VERSION=1.74.0` to use the oldest supported version instead of the latest.

    It uses the system clipboard while it runs. Copied text is put back afterwards, but a copied image or file is not.

5. **Check coverage**

    ```bash
    pnpm run test:coverage
    ```

    This runs the tests of the extension, core and CLI with coverage. Each has minimum values and writes a report to its own `coverage/` folder.

6. **Build a VSIX (optional)**

    Node.js 22 or later is required by the VSIX CLI:

    ```bash
    pnpm dlx @vscode/vsce@4.0.0 package --out copy-folder-structure.vsix
    ```

    Packaging runs the `vscode:prepublish` script, which performs a production build.

## Before Opening a Pull Request

Run the relevant checks locally before opening a pull request. CI covers the
additional operating-system and Node.js matrix, so contributors do not need to
reproduce every matrix job locally:

```bash
pnpm run format:check
pnpm run compile
pnpm run check-types:test
pnpm test
pnpm run test:vscode
pnpm run test:coverage
pnpm dlx @vscode/vsce@4.0.0 package --out copy-folder-structure.vsix
```

Add or update tests for behavior changes. Keep changes focused and follow the existing TypeScript, ESLint, and Prettier conventions.

## Dependency Changes

Use pnpm to add, remove, or update dependencies, and commit `package.json` and `pnpm-lock.yaml` changes together. Do not create or commit `package-lock.json`. `npm install` and `npm ci` are not supported for project dependencies.

## Continuous Integration

Pull requests targeting `main` and pushes to `main` run the **CI** workflow. It checks formatting, lint, types, and builds; runs Vitest on Windows, Ubuntu, and macOS using Node.js 24; runs the built extension on Ubuntu in the oldest supported and the latest VS Code; and has a separate Ubuntu job that tests the CLI and its package on Node.js 22.14.0 without publishing it. The workflow also uploads a coverage report and builds a VSIX artifact.

The **Release** and **Publish** workflows run the same checks first. Actions are pinned by commit, with the version in a comment; update both together.

`@types/vscode` stays at the oldest VS Code version in `engines`, so that newer APIs cannot be used by accident. Raise the two together, with the version in `ci.yml`.

## Pull Request Process

1. Create a branch from `main`, for example `fix/issue-123` or `feat/new-setting`.
2. Describe the problem and solution in the pull request, and link a related issue when applicable.
3. Include or update tests for behavior changes and list the checks you ran.
4. Address review feedback. After approval and required checks pass, a maintainer will merge the pull request.

By contributing, you agree that your contributions are licensed under the repository's [MIT License](LICENSE).
