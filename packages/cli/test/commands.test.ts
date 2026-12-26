import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClipboardUnavailableError } from '../src/adapters/clipboard.js';
import { NodeFileSystemAdapter } from '../src/adapters/nodeFileSystem.js';
import { runExecutable } from '../src/cli.js';
import { formatSuccessFooter } from '../src/success-footer.js';

const temporaryDirectories: string[] = [];

async function createTemporaryDirectory(): Promise<string> {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'folder-structure-cli-command-'));
    temporaryDirectories.push(directory);
    return directory;
}

afterEach(async () => {
    await Promise.all(
        temporaryDirectories
            .splice(0)
            .map((directory) => fs.rm(directory, { recursive: true, force: true })),
    );
});

async function runCommand(
    argv: string[],
    cwd: string,
    clipboard = { write: vi.fn().mockResolvedValue(undefined) },
    readStdin?: () => Promise<string>,
) {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const exitCode = await runExecutable({
        argv,
        stdinIsTTY: false,
        stdoutIsTTY: false,
        stdout: (text) => {
            stdout.push(text);
        },
        stderr: (text) => {
            stderr.push(text);
        },
        dependencies: {
            fileSystem: new NodeFileSystemAdapter(),
            clipboard,
            cwd,
            readStdin,
        },
    });
    return { exitCode, stdout: stdout.join(''), stderr: stderr.join(''), clipboard };
}

const SUCCESS_FOOTER = formatSuccessFooter();

function expectNoFooter(text: string): void {
    expect(text).not.toContain(SUCCESS_FOOTER);
}

describe('direct CLI commands', () => {
    it('runs copy without prompts and reports clipboard failures without changing destinations', async () => {
        const cwd = await createTemporaryDirectory();
        await fs.writeFile(path.join(cwd, 'visible.ts'), '');
        await fs.writeFile(path.join(cwd, '.secret'), '');
        const clipboard = { write: vi.fn().mockResolvedValue(undefined) };

        const result = await runCommand(
            ['copy', '--exclude', 'visible.ts', '--hidden'],
            cwd,
            clipboard,
        );

        expect(result.exitCode).toBe(0);
        expect(clipboard.write).toHaveBeenCalledOnce();
        expect(clipboard.write).toHaveBeenCalledWith(expect.stringContaining('.secret'));
        expect(clipboard.write).not.toHaveBeenCalledWith(expect.stringContaining('visible.ts'));
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('Copied 1 entry to the clipboard.');
        expectNoFooter(result.stderr);

        const failure = new Error('Clipboard unavailable');
        const failed = await runCommand(['copy'], cwd, {
            write: vi.fn().mockRejectedValue(failure),
        });
        expect(failed.exitCode).toBe(1);
        expect(failed.stderr).toContain('Clipboard unavailable');
        expect(failed.stdout).toBe('');
        expectNoFooter(failed.stderr);
    });

    it('starts multi-line clipboard messages on a fresh line', async () => {
        const cwd = await createTemporaryDirectory();
        await fs.writeFile(path.join(cwd, 'a.ts'), '');

        const sent = await runCommand(['copy'], cwd, {
            write: vi.fn().mockResolvedValue('terminal'),
        });
        expect(sent.exitCode).toBe(0);
        expect(sent.stderr.startsWith("\nSent 1 entry to your terminal's clipboard.\n")).toBe(true);

        const failed = await runCommand(['copy'], cwd, {
            write: vi
                .fn()
                .mockRejectedValue(new ClipboardUnavailableError(['No tool.', 'No terminal.'])),
        });
        expect(failed.exitCode).toBe(1);
        expect(failed.stderr.startsWith("\nCouldn't copy to the clipboard.\n- No tool.\n")).toBe(
            true,
        );

        const plain = await runCommand(['copy'], cwd);
        expect(plain.stderr.startsWith('Copied 1 entry')).toBe(true);
    });

    it('keeps export stdout limited to structure data when --output - is used', async () => {
        const cwd = await createTemporaryDirectory();
        await fs.writeFile(path.join(cwd, 'hello.txt'), '');

        const result = await runCommand(['export', '--output', '-'], cwd);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('Directory structure:');
        expect(result.stdout).toContain('hello.txt');
        expect(result.stdout.endsWith('\n')).toBe(true);
        expectNoFooter(result.stdout);
        expectNoFooter(result.stderr);
    });

    it('requires --force before replacing an exported file', async () => {
        const cwd = await createTemporaryDirectory();
        await fs.writeFile(path.join(cwd, 'hello.txt'), '');
        const outputPath = path.join(cwd, 'structure.txt');
        await fs.writeFile(outputPath, 'keep this');

        const refused = await runCommand(['export', '--output', outputPath], cwd);
        expect(refused.exitCode).toBe(1);
        expect(refused.stderr).toContain('Use --force');
        expectNoFooter(refused.stderr);
        await expect(fs.readFile(outputPath, 'utf8')).resolves.toBe('keep this');

        const replaced = await runCommand(['export', '--output', outputPath, '--force'], cwd);
        expect(replaced.exitCode).toBe(0);
        await expect(fs.readFile(outputPath, 'utf8')).resolves.toContain('hello.txt');
        expect(replaced.stdout).toBe('');
        expect(replaced.stderr).toContain('Exported');
        expectNoFooter(replaced.stderr);
    });

    it('creates a JSON structure with explicit confirmation and destination', async () => {
        const cwd = await createTemporaryDirectory();
        const destination = path.join(cwd, 'target');
        const input = path.join(cwd, 'structure.json');
        await fs.mkdir(destination);
        await fs.writeFile(input, '{"app":{"index.ts":null}}');

        const result = await runCommand(
            ['create', input, '--format', 'json', '--to', destination, '--yes'],
            cwd,
        );

        expect(result.exitCode).toBe(0);
        await expect(fs.readFile(path.join(destination, 'app', 'index.ts'), 'utf8')).resolves.toBe(
            '',
        );
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('Created 1 directory and 1 file');
        expectNoFooter(result.stderr);
    });

    it('defaults creation conflicts to fail, while skip preserves and replace requires explicit approval', async () => {
        const cwd = await createTemporaryDirectory();
        const destination = path.join(cwd, 'target');
        const input = path.join(cwd, 'structure.txt');
        await fs.mkdir(path.join(destination, 'app'), { recursive: true });
        await fs.writeFile(path.join(destination, 'app', 'existing.txt'), 'original');
        await fs.writeFile(
            input,
            'Directory structure:\n└── app/\n    ├── existing.txt\n    └── new.txt',
        );

        const failed = await runCommand(
            ['create', input, '--format', 'text', '--to', destination, '--yes'],
            cwd,
        );
        expect(failed.exitCode).toBe(1);
        expect(failed.stderr).toContain('No changes were made');
        expectNoFooter(failed.stderr);
        await expect(
            fs.readFile(path.join(destination, 'app', 'existing.txt'), 'utf8'),
        ).resolves.toBe('original');
        await expect(fs.stat(path.join(destination, 'app', 'new.txt'))).rejects.toMatchObject({
            code: 'ENOENT',
        });

        const skipped = await runCommand(
            [
                'create',
                input,
                '--format',
                'text',
                '--to',
                destination,
                '--yes',
                '--on-conflict',
                'skip',
            ],
            cwd,
        );
        expect(skipped.exitCode).toBe(0);
        await expect(
            fs.readFile(path.join(destination, 'app', 'existing.txt'), 'utf8'),
        ).resolves.toBe('original');
        await expect(fs.readFile(path.join(destination, 'app', 'new.txt'), 'utf8')).resolves.toBe(
            '',
        );
        expect(skipped.stderr).toContain('skipped 1 file');
        expectNoFooter(skipped.stderr);

        await fs.writeFile(path.join(destination, 'app', 'existing.txt'), 'replace me');
        const replaced = await runCommand(
            [
                'create',
                input,
                '--format',
                'text',
                '--to',
                destination,
                '--yes',
                '--on-conflict',
                'replace',
            ],
            cwd,
        );
        expect(replaced.exitCode).toBe(0);
        await expect(
            fs.readFile(path.join(destination, 'app', 'existing.txt'), 'utf8'),
        ).resolves.toBe('');
        expectNoFooter(replaced.stderr);

        // --yes changes nothing: existing files are still protected by --on-conflict alone.
        await fs.writeFile(path.join(destination, 'app', 'existing.txt'), 'keep');
        const withoutYes = ['create', input, '--to', destination];
        const refused = await runCommand(withoutYes, cwd);
        expect(refused.exitCode).toBe(1);
        expect(refused.stderr).toContain('No changes were made');
        await expect(
            fs.readFile(path.join(destination, 'app', 'existing.txt'), 'utf8'),
        ).resolves.toBe('keep');

        const allowed = await runCommand([...withoutYes, '--on-conflict', 'replace'], cwd);
        expect(allowed.exitCode).toBe(0);
        await expect(
            fs.readFile(path.join(destination, 'app', 'existing.txt'), 'utf8'),
        ).resolves.toBe('');
    });

    it('counts files, not groups of files with the same base name', async () => {
        const cwd = await createTemporaryDirectory();
        for (const name of ['a.js', 'a.ts', 'a.css', 'b.md']) {
            await fs.writeFile(path.join(cwd, name), '');
        }
        await fs.mkdir(path.join(cwd, 'empty'));

        const result = await runCommand(['copy'], cwd);
        expect(result.stderr).toContain('Copied 5 entries');
    });

    it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
        'undoes everything on %s, also when it is sent again meanwhile',
        async (signal) => {
            const cwd = await createTemporaryDirectory();
            const input = path.join(cwd, 'structure.json');
            const destination = path.join(cwd, 'target');
            await fs.mkdir(destination);
            await fs.writeFile(input, '{"one":{},"two":{},"three":{}}');
            const before = process.listeners(signal);
            // Only what the CLI added: the test runner may listen too.
            const send = (): number => {
                const added = process.listeners(signal).filter((l) => !before.includes(l));
                added.forEach((listener) => listener(signal));
                return added.length;
            };
            const handled: number[] = [];
            class InterruptedFileSystem extends NodeFileSystemAdapter {
                override async createDirectory(
                    ...args: Parameters<NodeFileSystemAdapter['createDirectory']>
                ) {
                    await super.createDirectory(...args);
                    if (String(args[0]).includes('two')) {
                        handled.push(send());
                    }
                }
                override async removeEmptyDirectory(
                    ...args: Parameters<NodeFileSystemAdapter['removeEmptyDirectory']>
                ) {
                    handled.push(send());
                    await super.removeEmptyDirectory(...args);
                }
            }
            const stderr: string[] = [];
            const exitCode = await runExecutable({
                argv: ['create', input, '--to', destination],
                stderr: (text) => void stderr.push(text),
                dependencies: {
                    fileSystem: new InterruptedFileSystem(),
                    clipboard: { write: vi.fn() },
                    cwd,
                },
            });

            expect(exitCode).toBe(1);
            expect(stderr.join('')).toContain('Creation was interrupted.');
            expect(handled).toEqual([1, 1, 1]);
            await expect(fs.readdir(destination)).resolves.toEqual([]);
            expect(process.listeners(signal)).toEqual(before);
        },
    );

    it('rejects invalid input and destinations before creating anything', async () => {
        const cwd = await createTemporaryDirectory();
        const destination = path.join(cwd, 'target');
        const invalidInput = path.join(cwd, 'invalid.txt');
        await fs.mkdir(destination);
        await fs.writeFile(invalidInput, 'Directory structure:\n        └── app/');

        const invalid = await runCommand(
            ['create', invalidInput, '--format', 'text', '--to', destination, '--yes'],
            cwd,
        );
        expect(invalid.exitCode).toBe(1);
        expect(invalid.stderr).toContain('Invalid plain-text structure lines');
        expectNoFooter(invalid.stderr);
        await expect(fs.stat(path.join(destination, 'app'))).rejects.toMatchObject({
            code: 'ENOENT',
        });

        const validInput = path.join(cwd, 'valid.json');
        await fs.writeFile(validInput, '{"app":{}}');
        const invalidDestination = await runCommand(
            ['create', validInput, '--format', 'json', '--to', path.join(cwd, 'missing'), '--yes'],
            cwd,
        );
        expect(invalidDestination.exitCode).toBe(1);
        expect(invalidDestination.stderr).toBe(
            `Folder not found: ${path.join(cwd, 'missing')}. Create it first.\n`,
        );
        expectNoFooter(invalidDestination.stderr);
        await expect(fs.stat(path.join(cwd, 'missing'))).rejects.toMatchObject({
            code: 'ENOENT',
        });
    });

    describe('create from standard input, and without --format', () => {
        const piped = (text: string) => () => Promise.resolve(text);
        const withTarget = async () => {
            const cwd = await createTemporaryDirectory();
            const target = path.join(cwd, 'target');
            await fs.mkdir(target);
            return { cwd, target };
        };

        it('creates a structure piped in with "-", detecting plain text', async () => {
            const { cwd, target } = await withTarget();
            const result = await runCommand(
                ['create', '-', '--to', target, '--yes'],
                cwd,
                undefined,
                piped('Directory structure:\n└── app/\n    ├── index.ts\n    └── README'),
            );
            expect(result.exitCode).toBe(0);
            await expect(fs.readFile(path.join(target, 'app', 'index.ts'), 'utf8')).resolves.toBe(
                '',
            );
            await expect(fs.readFile(path.join(target, 'app', 'README'), 'utf8')).resolves.toBe('');
            expectNoFooter(result.stderr);
        });

        it('detects JSON, with comments, and keeps the root folder of text without a heading', async () => {
            const { cwd, target } = await withTarget();
            const json = await runCommand(
                ['create', '-', '--to', target, '--yes'],
                cwd,
                undefined,
                piped('{\n  "api": { # service\n    "server": "ts"\n  }\n}'),
            );
            expect(json.exitCode).toBe(0);
            await expect(fs.stat(path.join(target, 'api', 'server.ts'))).resolves.toBeTruthy();

            const noHeading = await runCommand(
                ['create', '-', '--to', target, '--yes'],
                cwd,
                undefined,
                piped('└── web/\n    └── main.ts\n'),
            );
            expect(noHeading.exitCode).toBe(0);
            await expect(fs.stat(path.join(target, 'web', 'main.ts'))).resolves.toBeTruthy();
        });

        it('detects the format of a file when --format is left out', async () => {
            const { cwd, target } = await withTarget();
            const file = path.join(cwd, 'structure');
            await fs.writeFile(file, '{"lib":{"index":"js"}}');
            const result = await runCommand(['create', file, '--to', target, '--yes'], cwd);
            expect(result.exitCode).toBe(0);
            await expect(fs.stat(path.join(target, 'lib', 'index.js'))).resolves.toBeTruthy();
        });

        it('stops before creating anything when the piped structure is invalid', async () => {
            const { cwd, target } = await withTarget();
            const result = await runCommand(
                ['create', '-', '--to', target, '--yes'],
                cwd,
                undefined,
                piped('Directory structure:\n        └── deep.ts'),
            );
            expect(result.exitCode).toBe(1);
            expect(result.stderr).toContain('Invalid plain-text structure lines: 2.');
            expect(result.stderr).toContain('- line 2: └── deep.ts');
            expect(result.stderr).toContain('No files or directories were created.');
            expect(await fs.readdir(target)).toEqual([]);
        });

        it('reports empty input and an input that cannot be read', async () => {
            const { cwd, target } = await withTarget();
            const empty = await runCommand(
                ['create', '-', '--to', target, '--yes'],
                cwd,
                undefined,
                piped('   \n'),
            );
            expect(empty.exitCode).toBe(1);
            expect(empty.stderr).toContain('Empty input or no valid lines.');

            const broken = await runCommand(
                ['create', '-', '--to', target, '--yes'],
                cwd,
                undefined,
                () => Promise.reject(new Error('Nothing was piped in.')),
            );
            expect(broken.exitCode).toBe(1);
            expect(broken.stderr).toContain('Nothing was piped in.');
        });
    });

    it('does not prompt for explicit commands and safely rejects non-TTY menu invocation', async () => {
        const cwd = await createTemporaryDirectory();
        const noCommand = await runExecutable({
            argv: [],
            stdinIsTTY: false,
            stdoutIsTTY: false,
            stdout: vi.fn(),
            stderr: vi.fn(),
            dependencies: {
                fileSystem: new NodeFileSystemAdapter(),
                clipboard: { write: vi.fn() },
                cwd,
            },
        });
        expect(noCommand).toBe(2);

        const help = await runCommand(['--help'], cwd);
        expect(help.exitCode).toBe(0);
        expect(help.stdout).toContain('Commands:');
        expectNoFooter(help.stdout);
        expectNoFooter(help.stderr);

        const invalid = await runCommand(['unknown'], cwd);
        expect(invalid.exitCode).toBe(2);
        expect(invalid.stderr).toContain('Unknown command');
        expectNoFooter(invalid.stderr);
    });
});
