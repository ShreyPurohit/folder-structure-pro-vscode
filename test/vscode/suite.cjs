// Runs inside VS Code. It covers what the mock in test/__mocks__ cannot prove: that the built
// extension loads, and works with the real file system, settings, clipboard and webview.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vscode = require('vscode');

const EXTENSION_ID = 'iamshreydxv.copy-folder-structure';
const TIMEOUT_MS = 20_000;

const inWorkspace = (...segments) =>
    vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, ...segments);

async function readText(uri) {
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

async function waitFor(description, condition) {
    const deadline = Date.now() + TIMEOUT_MS;
    while (!condition()) {
        assert.ok(Date.now() < deadline, `Timed out waiting for ${description}.`);
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
}

/** Runs a command and returns what it put on the clipboard. */
async function copiedBy(command, ...args) {
    await vscode.env.clipboard.writeText('(nothing was copied)');
    await vscode.commands.executeCommand(command, ...args);
    return vscode.env.clipboard.readText();
}

/** Opens the Create panel as if `clicked` was right-clicked, and counts folder pickers. */
async function openCreatePanel(clicked) {
    const { showOpenDialog, createWebviewPanel } = vscode.window;
    const page = { messages: [], closed: false, pickers: 0, send: undefined };
    vscode.window.showOpenDialog = async () => {
        page.pickers++;
    };
    vscode.window.createWebviewPanel = (...args) => {
        const panel = createWebviewPanel(...args);
        panel.onDidDispose(() => (page.closed = true));
        const { webview } = panel;
        return {
            dispose: () => panel.dispose(),
            onDidDispose: panel.onDidDispose,
            webview: {
                set html(value) {
                    page.html = value;
                    webview.html = value;
                },
                postMessage: (message) => webview.postMessage(message),
                onDidReceiveMessage(handler) {
                    page.send = handler;
                    return webview.onDidReceiveMessage((message) => {
                        page.messages.push(message);
                        return handler(message);
                    });
                },
            },
        };
    };
    try {
        await vscode.commands.executeCommand('extension.createProjectFromStructure', clicked);
    } finally {
        Object.assign(vscode.window, { showOpenDialog, createWebviewPanel });
    }
    return page;
}

/** A file system like a remote one: its own scheme, and no trash. */
function registerRemoteLikeFileSystem(files) {
    const { FileType, FileSystemError } = vscode;
    const changed = new vscode.EventEmitter();
    const find = ({ path }) => {
        if (files.has(path)) {
            return { type: FileType.File, ctime: 0, mtime: 0, size: files.get(path).length };
        }
        if ([...files.keys()].some((file) => file.startsWith(`${path.replace(/\/$/, '')}/`))) {
            return { type: FileType.Directory, ctime: 0, mtime: 0, size: 0 };
        }
        throw FileSystemError.FileNotFound(path);
    };
    return vscode.workspace.registerFileSystemProvider('fsp-remote', {
        onDidChangeFile: changed.event,
        watch: () => ({ dispose() {} }),
        stat: find,
        readDirectory: () => [],
        createDirectory() {},
        readFile: (uri) => find(uri) && files.get(uri.path),
        writeFile: (uri, content) => void files.set(uri.path, content),
        delete: (uri) => void (find(uri) && files.delete(uri.path)),
        rename(from, to) {
            files.set(to.path, files.get(from.path));
            files.delete(from.path);
        },
    });
}

/** Creates a file that already exists, and returns the question that was asked. */
async function questionWhenReplacing(destination, name, answer) {
    const page = await openCreatePanel(destination);
    const { showWarningMessage } = vscode.window;
    const questions = [];
    vscode.window.showWarningMessage = async (message) => {
        questions.push(message);
        return answer;
    };
    try {
        await page.send({ command: 'submit', format: 'Plain Text Format', text: `└── ${name}` });
    } finally {
        vscode.window.showWarningMessage = showWarningMessage;
    }
    if (!page.closed) {
        await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }
    assert.equal(questions.length, 1, questions.join('\n'));
    return questions[0];
}

const tests = {
    async 'loads when one of its commands runs, not when VS Code starts'() {
        const extension = vscode.extensions.getExtension(EXTENSION_ID);
        // Long enough for extensions that load after startup.
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        assert.equal(extension.isActive, false);
        const uri = inWorkspace('.gitignore');
        assert.equal(await copiedBy('extension.copyFileName', uri), '.gitignore');
        assert.equal(extension.isActive, true);
    },

    async 'activates and registers every command in package.json'() {
        const extension = vscode.extensions.getExtension(EXTENSION_ID);
        assert.ok(extension, 'The extension is not installed.');
        await extension.activate();
        const registered = await vscode.commands.getCommands(true);
        for (const { command } of extension.packageJSON.contributes.commands) {
            assert.ok(registered.includes(command), `${command} is not registered.`);
        }
    },

    async 'takes no shortcut, and names every command so it can be found'() {
        const { contributes } = vscode.extensions.getExtension(EXTENSION_ID).packageJSON;
        assert.equal(contributes.keybindings, undefined);
        assert.deepEqual(
            contributes.commands.map(({ category, title }) => `${category}: ${title}`),
            [
                'Copy Folder Structure As: Plain Text',
                'Copy Folder Structure As: JSON',
                'Folder Structure Pro: Create Folder Structure',
                'Folder Structure Pro: Copy File Name',
                'Folder Structure Pro: Copy Line Path',
                "Folder Structure Pro: What's New",
            ],
        );
    },

    async 'copies a folder as text, without hidden, ignored or node_modules entries'() {
        assert.equal(
            await copiedBy('extension.copyFolderStructureAsPlainText', inWorkspace('project')),
            [
                'Directory structure:',
                '└── project/',
                '    ├── README.md',
                '    └── src/',
                '        └── index.ts',
            ].join('\n'),
        );
    },

    async 'copies a folder as JSON and follows a changed setting'() {
        const settings = vscode.workspace.getConfiguration('folderStructure');
        await settings.update('respectGitignore', false, vscode.ConfigurationTarget.Global);
        try {
            const copied = await copiedBy(
                'extension.copyFolderStructureAsJson',
                inWorkspace('project'),
            );
            assert.deepEqual(JSON.parse(copied), {
                project: { README: 'md', dist: { bundle: 'js' }, src: { index: 'ts' } },
            });
        } finally {
            await settings.update('respectGitignore', undefined, vscode.ConfigurationTarget.Global);
        }
    },

    async 'copies a subfolder with the rules of its repository, and a linked folder'() {
        assert.deepEqual(
            JSON.parse(
                await copiedBy(
                    'extension.copyFolderStructureAsJson',
                    inWorkspace('repository', 'packages', 'web'),
                ),
            ),
            { web: { index: 'ts' } },
        );
        // Outside a repository, the rules start at the workspace folder.
        assert.deepEqual(
            JSON.parse(
                await copiedBy(
                    'extension.copyFolderStructureAsJson',
                    inWorkspace('plain', 'nested'),
                ),
            ),
            { nested: { a: 'ts' } },
        );
        assert.deepEqual(
            JSON.parse(
                await copiedBy('extension.copyFolderStructureAsJson', inWorkspace('linked')),
            ),
            { linked: { README: 'md', src: { index: 'ts' } } },
        );
    },

    async 'shows hidden files when the setting allows them, but never .git'() {
        const settings = vscode.workspace.getConfiguration('folderStructure');
        await settings.update('ignorePatterns', [], vscode.ConfigurationTarget.Global);
        try {
            const copied = await copiedBy(
                'extension.copyFolderStructureAsJson',
                inWorkspace('repository'),
            );
            assert.deepEqual(JSON.parse(copied), {
                repository: {
                    '.gitignore': 'file',
                    packages: { web: { '.env': 'file', index: 'ts' } },
                },
            });
        } finally {
            await settings.update('ignorePatterns', undefined, vscode.ConfigurationTarget.Global);
        }
    },

    async 'copies a file name and a line path'() {
        const file = inWorkspace('project', 'README.md');
        assert.equal(await copiedBy('extension.copyFileName', file), 'README.md');

        const editor = await vscode.window.showTextDocument(file);
        editor.selection = new vscode.Selection(1, 0, 1, 0);
        assert.equal(await copiedBy('extension.copyLinePath'), 'project/README.md:2');
    },

    async 'works with files that are not on this computer'() {
        const text = (value) => new TextEncoder().encode(value);
        const files = new Map([['/home/a.ts', text('old')]]);
        const provider = registerRemoteLikeFileSystem(files);
        try {
            const home = vscode.Uri.from({ scheme: 'fsp-remote', path: '/home' });
            const file = vscode.Uri.joinPath(home, 'a.ts');
            assert.equal(await copiedBy('extension.copyFileName', file), 'a.ts');

            assert.match(await questionWhenReplacing(home, 'a.ts', 'Replace'), /has no Trash/);
            assert.deepEqual([...files.keys()], ['/home/a.ts']);
            assert.equal(files.get('/home/a.ts').length, 0);
        } finally {
            provider.dispose();
        }
    },

    async 'creates and copies names with spaces, #, % and accents'() {
        const parent = inWorkspace('100% #1 ünï %20');
        await vscode.workspace.fs.createDirectory(parent);
        // JSON, because " #" starts a comment in plain text.
        const text = JSON.stringify({ 'my #app 50%': { 'é %23': 'ts', 'C#-notes': 'md' } });
        const page = await openCreatePanel(parent);
        await page.send({ command: 'submit', format: 'JSON Format', text });
        const app = vscode.Uri.joinPath(parent, 'my #app 50%');
        assert.deepEqual(fs.readdirSync(parent.fsPath), ['my #app 50%']);
        assert.deepEqual(fs.readdirSync(app.fsPath).sort(), ['C#-notes.md', 'é %23.ts']);
        const copied = await copiedBy('extension.copyFolderStructureAsPlainText', app);
        assert.match(copied, /my #app 50%\/\n/);
        assert.match(copied, /é %23\.ts/);
    },

    async 'knows that this computer has a Trash, without putting anything in it'() {
        const destination = inWorkspace('destination');
        const question = await questionWhenReplacing(destination, 'keep.txt', undefined);
        assert.match(question, /moves their old versions to the Trash/);
        assert.deepEqual(fs.readdirSync(destination.fsPath), ['keep.txt']);
        assert.equal(await readText(vscode.Uri.joinPath(destination, 'keep.txt')), 'keep me');
    },

    async 'offers the folder that contains a clicked file'() {
        const page = await openCreatePanel(inWorkspace('destination', 'keep.txt'));
        assert.equal(page.pickers, 0);
        assert.match(page.html, /data-name="destination"/);
        await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
        await waitFor('the panel to close', () => page.closed);
    },

    async 'opens the Create panel and creates the structure on disk'() {
        const destination = inWorkspace('destination');
        const page = await openCreatePanel(destination);
        assert.equal(page.pickers, 0, 'Asked for a folder although one was clicked.');

        // The page sends this by itself, so its script ran under the real security policy.
        await waitFor('the Create panel to load', () =>
            page.messages.some(({ command }) => command === 'validate'),
        );

        const submit = {
            command: 'submit',
            format: 'Plain Text Format',
            text: '├── app/\n│   └── index.ts\n└── notes.md',
        };
        await Promise.all([page.send(submit), page.send(submit)]); // a double click

        assert.equal(await readText(vscode.Uri.joinPath(destination, 'app', 'index.ts')), '');
        const entries = await vscode.workspace.fs.readDirectory(destination);
        assert.deepEqual(entries.map(([name]) => name).sort(), ['app', 'keep.txt', 'notes.md']);
        assert.equal(await readText(vscode.Uri.joinPath(destination, 'keep.txt')), 'keep me');
        await waitFor('the panel to close', () => page.closed);
    },
};

exports.run = async () => {
    const clipboard = await vscode.env.clipboard.readText();
    const failed = [];
    const report = [];
    try {
        for (const [name, test] of Object.entries(tests)) {
            try {
                await test();
                report.push(`  ✓ ${name}`);
            } catch (error) {
                failed.push(name);
                report.push(`  ✗ ${name}\n${error instanceof Error ? error.stack : error}`);
            }
        }
    } finally {
        await vscode.env.clipboard.writeText(clipboard);
    }
    const passed = Object.keys(tests).length - failed.length;
    report.push(`VS Code ${vscode.version}: ${passed} passed, ${failed.length} failed`);
    fs.writeFileSync(process.env.FSP_RESULTS_FILE, report.join('\n'));
    if (failed.length > 0) {
        throw new Error(`${failed.length} failed: ${failed.join('; ')}`);
    }
};
