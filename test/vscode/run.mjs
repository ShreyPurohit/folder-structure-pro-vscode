// Runs suite.cjs inside a real VS Code, against the built extension and a throwaway workspace.
// FSP_VSCODE_VERSION picks the version, for example 1.74.0. The default is the latest stable.
import { runTests } from '@vscode/test-electron';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const repository = path.resolve(import.meta.dirname, '../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'fsp-vscode-'));
const workspace = path.join(temporary, 'workspace');
const resultsFile = path.join(temporary, 'results.txt');

const files = {
    '.gitignore': '*.workspace-rule\n',
    'plain/nested/a.ts': '',
    'plain/nested/b.workspace-rule': '',
    'project/.gitignore': 'dist/\n',
    'project/.env': '',
    'project/README.md': 'line one\nline two\n',
    'project/dist/bundle.js': '',
    'project/node_modules/dependency/index.js': '',
    'project/src/index.ts': '',
    'destination/keep.txt': 'keep me',
    'repository/.git/HEAD': '',
    'repository/.gitignore': 'dist/\n',
    'repository/packages/web/.env': '',
    'repository/packages/web/index.ts': '',
    'repository/packages/web/dist/bundle.js': '',
};
for (const [name, content] of Object.entries(files)) {
    const file = path.join(workspace, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
}
// A junction needs no special rights on Windows; other systems ignore the type.
fs.symlinkSync(path.join(workspace, 'project'), path.join(workspace, 'linked'), 'junction');

try {
    await runTests({
        version: process.env.FSP_VSCODE_VERSION || 'stable',
        extensionDevelopmentPath: repository,
        extensionTestsPath: path.join(repository, 'test/vscode/suite.cjs'),
        // VS Code's own log would bury the results, so it is off and they come through a file.
        extensionTestsEnv: { FSP_RESULTS_FILE: resultsFile },
        launchArgs: [
            workspace,
            // A profile of its own, so the user's settings and extensions play no part. The
            // default is inside the repository, where the path can be too long for a socket.
            `--user-data-dir=${path.join(temporary, 'user')}`,
            '--log=off',
            '--disable-extensions',
            '--disable-workspace-trust',
            '--skip-welcome',
            '--skip-release-notes',
        ],
    });
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
} finally {
    if (fs.existsSync(resultsFile)) {
        console.log(fs.readFileSync(resultsFile, 'utf8'));
    } else {
        console.error('VS Code closed without running the tests.');
        process.exitCode = 1;
    }
    // VS Code can hold its profile for a moment after closing, on Windows above all.
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
