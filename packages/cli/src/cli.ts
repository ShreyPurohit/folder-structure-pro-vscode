import {
    FolderFileSystemError,
    countEntries,
    executeStructureCreation,
    formatJson,
    formatPlainText,
    parseStructureInput,
    planStructureCreation,
    StructureCreationExecutionError,
    traverseFolderStructure,
    type FolderStructure,
    type PlannedCreationEntry,
} from '@folder-structure-pro/core';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
    CliArgumentError,
    formatCliHelp,
    parseCliArguments,
    parsePatterns,
    type ParsedCliArguments,
    type ScanCommandOptions,
} from './arguments.js';
import {
    ClipboardUnavailableError,
    describeCopy,
    systemClipboard,
    type ClipboardAdapter,
} from './adapters/clipboard.js';
import { EditorUnavailableError, systemEditor, type EditorAdapter } from './adapters/editor.js';
import { isRemoteSession } from './adapters/nativeClipboard.js';
import { exportStructure } from './adapters/nodeOutput.js';
import { NodeFileSystemAdapter } from './adapters/nodeFileSystem.js';
import { readStdinText } from './adapters/stdin.js';
import { CANCELLED, createCliPrompts, type CliPrompts, type PromptResult } from './presentation.js';
import { formatSuccessFooter } from './success-footer.js';
import {
    buildEditorText,
    formatStructureProblem,
    parseStructureOrThrow,
    type InvalidStructure,
    stripEditorComments,
} from './structure-input.js';

export type CliWriter = (text: string) => void | Promise<void>;

export interface CliDependencies {
    fileSystem: NodeFileSystemAdapter;
    clipboard: ClipboardAdapter;
    prompts: CliPrompts;
    cwd: string;
    /** Defaults to process.env; used to detect SSH sessions. */
    env?: NodeJS.ProcessEnv;
    /** Opens the user's text editor to paste a structure. Defaults to the system editor. */
    editor?: EditorAdapter;
}

export type ExecutableDependencies = Omit<CliDependencies, 'prompts'> &
    Partial<Pick<CliDependencies, 'prompts'>> & {
        /** Reads standard input for `create -`. Defaults to process.stdin. */
        readStdin?: () => Promise<string>;
    };

export interface RunExecutableOptions {
    stdinIsTTY?: boolean;
    stdoutIsTTY?: boolean;
    argv?: readonly string[];
    stdout?: CliWriter;
    stderr?: CliWriter;
    dependencies?: ExecutableDependencies;
}

function isCancelled<T>(value: PromptResult<T>): value is typeof CANCELLED {
    return value === CANCELLED;
}

/** Thrown when the user cancels a prompt (Esc or Ctrl+C); handled once at the top of the flow. */
class PromptCancelled extends Error {}

/** Unwraps a prompt result, turning a cancellation into a PromptCancelled error. */
async function answer<T>(pending: Promise<PromptResult<T>>): Promise<T> {
    const result = await pending;
    if (isCancelled(result)) {
        throw new PromptCancelled();
    }
    return result;
}

/** What was found inside the scanned folder, which is itself the only root entry. */
function summarizeStructure(structure: FolderStructure): { entries: number; directories: number } {
    const { folders, files } = countEntries(structure);
    const directories = folders - Object.keys(structure).length;
    return { entries: directories + files, directories };
}

async function resolveScanRoot(
    fileSystem: NodeFileSystemAdapter,
    cwd: string,
    requestedDirectory: string,
): Promise<ReturnType<NodeFileSystemAdapter['toFolderPath']>> {
    const rootPath = fileSystem.toFolderPath(path.resolve(cwd, requestedDirectory.trim() || cwd));
    const { kind } = await fileSystem.lstat(rootPath);
    if (kind === 'symlink') {
        // Reading it checks now, before any questions, that the link leads to a directory.
        await fileSystem.readDirectory(rootPath).catch((cause: unknown) => {
            throw new FolderFileSystemError(
                'NOT_DIRECTORY',
                'This link does not lead to a folder that can be read.',
                { cause },
            );
        });
    } else if (kind !== 'directory') {
        throw new FolderFileSystemError('NOT_DIRECTORY', 'Choose an existing directory.');
    }
    return rootPath;
}

async function generateStructure(
    fileSystem: NodeFileSystemAdapter,
    rootPath: ReturnType<NodeFileSystemAdapter['toFolderPath']>,
    options: Omit<ScanCommandOptions, 'directory'>,
): Promise<{ content: string; entries: number; directories: number }> {
    const structure = await traverseFolderStructure(fileSystem, rootPath, {
        ignorePatterns: ['node_modules', ...options.ignorePatterns],
        respectGitignore: options.respectGitignore,
        includeHidden: options.includeHidden,
        maxDepth: options.maxDepth,
    });
    const content = options.format === 'text' ? formatPlainText(structure) : formatJson(structure);
    const summary = summarizeStructure(structure);
    return { content, ...summary };
}

function createBoundedPreview(content: string, maxLines = 12, maxCharacters = 1200): string {
    if (maxLines < 1 || maxCharacters < 1) {
        throw new RangeError('Preview limits must be positive.');
    }

    const lines: string[] = [];
    let characters = 0;
    let truncated = false;
    for (const line of content.split('\n')) {
        if (lines.length >= maxLines || characters + line.length > maxCharacters) {
            truncated = true;
            break;
        }
        lines.push(line);
        characters += line.length + 1;
    }

    if (truncated) {
        lines.push('… preview truncated');
    }
    return lines.join('\n');
}

function formatCreationPreview(entries: readonly PlannedCreationEntry[]): string {
    return entries
        .map((entry) => {
            const action =
                entry.status === 'missing'
                    ? 'create'
                    : entry.status === 'existing-directory'
                      ? 'reuse'
                      : 'conflict';
            const suffix = entry.kind === 'directory' ? '/' : '';
            return `[${action}] ${entry.relativePath}${suffix}`;
        })
        .join('\n');
}

function creationSummary(entries: readonly PlannedCreationEntry[], conflictCount: number): string {
    const directories = entries.filter((entry) => entry.kind === 'directory');
    const files = entries.filter((entry) => entry.kind === 'file');
    return `${directories.filter((entry) => entry.status === 'missing').length} directories to create, ${directories.filter((entry) => entry.status === 'existing-directory').length} directories to reuse, ${files.filter((entry) => entry.status === 'missing').length} files to create, ${conflictCount} existing file conflicts`;
}

function countLabel(count: number, singular: string): string {
    const plural = singular.endsWith('y') ? `${singular.slice(0, -1)}ies` : `${singular}s`;
    return `${count} ${count === 1 ? singular : plural}`;
}

function formatExecutionError(error: StructureCreationExecutionError): string {
    if (error.cause instanceof Error && error.cause.name === 'AbortError') {
        return error.message.replace(/^Creation stopped at "[^"]*"\./, 'Creation was interrupted.');
    }
    const cause =
        error.cause instanceof FolderFileSystemError
            ? `${error.cause.message} (${error.cause.code})`
            : error.cause instanceof Error
              ? error.cause.message
              : 'Filesystem operation failed.';
    return `${error.message}\nCause: ${cause}`;
}

async function readStructureText(
    fileSystem: NodeFileSystemAdapter,
    cwd: string,
    requestedPath: string,
): Promise<string> {
    const structureFilePath = fileSystem.toFolderPath(path.resolve(cwd, requestedPath.trim()));
    const structureFileMetadata = await fileSystem.lstat(structureFilePath);
    if (
        structureFileMetadata.kind !== 'file' ||
        structureFileMetadata.symlink !== 'not-a-symlink'
    ) {
        throw new FolderFileSystemError(
            'INVALID_PATH',
            'The structure input must be a regular, non-symbolic-link file.',
        );
    }
    return fileSystem.readText(structureFilePath);
}

/** Sets a multi-line message apart with a blank line before and after; one-liners are unchanged. */
function formatBlock(message: string): string {
    return message.includes('\n') ? `\n${message}\n` : message;
}

function formatCommandError(error: unknown): string {
    if (error instanceof StructureCreationExecutionError) {
        return formatExecutionError(error);
    }
    if (error instanceof FolderFileSystemError) {
        return `${error.message} (${error.code})`;
    }
    return error instanceof Error ? error.message : 'An unexpected error occurred.';
}

async function planCreation(
    fileSystem: NodeFileSystemAdapter,
    destination: string,
    structure: FolderStructure,
): ReturnType<typeof planStructureCreation> {
    const folder = fileSystem.toFolderPath(destination);
    if (!(await fileSystem.exists(folder))) {
        throw new Error(`Folder not found: ${destination}. Create it first.`);
    }
    return planStructureCreation(fileSystem, folder, structure);
}

/** Ctrl+C, a request to stop, and closing the terminal. */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/**
 * Runs the creation so that Ctrl+C stops it between steps and undoes it, instead of ending
 * the process halfway through. Pressing it again does not stop the undoing.
 */
async function createAllOrNothing(
    ...[fileSystem, plan, conflictResolution]: Parameters<typeof executeStructureCreation>
): ReturnType<typeof executeStructureCreation> {
    const controller = new AbortController();
    const onInterrupt = (): void => controller.abort();
    STOP_SIGNALS.forEach((signal) => process.on(signal, onInterrupt));
    try {
        return await executeStructureCreation(fileSystem, plan, conflictResolution, {
            signal: controller.signal,
        });
    } finally {
        STOP_SIGNALS.forEach((signal) => process.off(signal, onInterrupt));
    }
}

function formatCreationResult(
    result: Awaited<ReturnType<typeof executeStructureCreation>>,
): string {
    const summary = `Created ${countLabel(result.directoriesCreated, 'directory')} and ${countLabel(result.filesCreated, 'file')}; reused ${countLabel(result.directoriesReused, 'directory')}, replaced ${countLabel(result.filesReplaced, 'file')}, and skipped ${countLabel(result.filesSkipped, 'file')}.`;
    return result.leftoverBackups.length === 0
        ? summary
        : `${summary}\nCopies of the replaced files could not be removed: ${result.leftoverBackups.join(', ')}`;
}

async function runDirectCommand(
    command: Exclude<ParsedCliArguments, { kind: 'interactive' | 'help' | 'version' }>,
    dependencies: ExecutableDependencies,
    stdout: CliWriter,
    stderr: CliWriter,
): Promise<number> {
    const { fileSystem, clipboard, cwd } = dependencies;
    try {
        if (command.kind === 'copy' || command.kind === 'export') {
            const rootPath = await resolveScanRoot(fileSystem, cwd, command.options.directory);
            const generated = await generateStructure(fileSystem, rootPath, command.options);
            if (command.kind === 'copy') {
                const method = await clipboard.write(generated.content);
                const message = describeCopy(countLabel(generated.entries, 'entry'), method);
                await stderr(`${formatBlock(message)}\n`);
                return 0;
            }

            if (command.output === '-') {
                await stdout(`${generated.content}\n`);
                return 0;
            }
            const result = await exportStructure(
                fileSystem,
                command.output,
                cwd,
                generated.content,
                async (filePath) => {
                    if (command.force) {
                        return true;
                    }
                    throw new FolderFileSystemError(
                        'ALREADY_EXISTS',
                        `Output file already exists: ${filePath}. Use --force to replace it.`,
                    );
                },
            );
            await stderr(`Exported ${countLabel(generated.entries, 'entry')} to ${result}.\n`);
            return 0;
        }

        const structureText =
            command.structureFile === '-'
                ? await (dependencies.readStdin ?? readStdinText)()
                : await readStructureText(fileSystem, cwd, command.structureFile);
        const structure = parseStructureOrThrow(structureText, command.format);
        const destination = path.resolve(cwd, command.destination);
        const plan = await planCreation(fileSystem, destination, structure);
        if (command.onConflict === 'fail' && plan.conflicts.length > 0) {
            throw new FolderFileSystemError(
                'ALREADY_EXISTS',
                `${plan.conflicts.length} existing file conflict(s) found. No changes were made; use --on-conflict skip or --on-conflict replace.`,
            );
        }
        const result = await createAllOrNothing(
            fileSystem,
            plan,
            command.onConflict === 'replace' ? 'replace' : 'skip',
        );
        await stderr(`${formatCreationResult(result)}\n`);
        return 0;
    } catch (error) {
        const message = formatCommandError(error);
        await stderr(
            `${error instanceof ClipboardUnavailableError ? formatBlock(message) : message}\n`,
        );
        return 1;
    }
}

type ScanOptions = Omit<ScanCommandOptions, 'directory'>;

/** Named in the confirmDefaultOptions prompt: keep the two in step. */
const DEFAULT_SCAN_OPTIONS: ScanOptions = {
    format: 'text',
    ignorePatterns: [],
    respectGitignore: true,
    includeHidden: false,
};

async function askScanOptions(prompts: CliPrompts): Promise<ScanOptions> {
    const format = await answer(prompts.chooseFormat());

    const filters = await answer(prompts.chooseFilters());

    const rawPatterns = await answer(prompts.enterIgnorePatterns());

    const rawDepth = await answer(prompts.enterMaxDepth());

    const normalizedDepth = rawDepth.trim();
    if (normalizedDepth !== '' && !/^\d+$/.test(normalizedDepth)) {
        throw new RangeError('Maximum depth must be a non-negative whole number.');
    }
    const maxDepth = normalizedDepth === '' ? undefined : Number.parseInt(normalizedDepth, 10);
    if (maxDepth !== undefined && (!Number.isSafeInteger(maxDepth) || maxDepth < 0)) {
        throw new RangeError('Maximum depth must be a non-negative whole number.');
    }

    return { format, ...filters, ignorePatterns: parsePatterns(rawPatterns), maxDepth };
}

export async function runCli(dependencies: CliDependencies): Promise<number> {
    const { fileSystem, clipboard, prompts, cwd } = dependencies;
    try {
        prompts.intro('Folder Structure Pro');
        const operation = await answer(prompts.chooseOperation());
        if (operation === 'create') {
            return await runStructureCreation(dependencies);
        }

        const requestedTarget = await answer(prompts.chooseTarget(cwd));

        const rootPath = await resolveScanRoot(fileSystem, cwd, requestedTarget);

        const options = (await answer(prompts.confirmDefaultOptions()))
            ? DEFAULT_SCAN_OPTIONS
            : await askScanOptions(prompts);

        const generated = await prompts.withSpinner('Scanning folder…', 'Folder scanned', () =>
            generateStructure(fileSystem, rootPath, options),
        );
        const summaryText = `${generated.entries} entries (${generated.directories} directories); ${generated.content.length} characters`;
        prompts.showPreview(createBoundedPreview(generated.content), summaryText);

        // Ask before the menu, so a copy that cannot work is not offered at all.
        const copyBlocker = await clipboard.unavailableReason?.();
        if (copyBlocker !== undefined) {
            prompts.warn(copyBlocker);
        }
        const destination = await answer(
            prompts.chooseDestination({
                offerPrint:
                    copyBlocker !== undefined || isRemoteSession(dependencies.env ?? process.env),
                offerClipboard: copyBlocker === undefined,
            }),
        );

        const entriesLabel = `${generated.entries} ${generated.entries === 1 ? 'entry' : 'entries'}`;
        const printStructure = (): number => {
            prompts.printContent(generated.content);
            prompts.outro(`Printed ${entriesLabel}.${formatSuccessFooter()}`);
            return 0;
        };

        if (destination === 'print') {
            return printStructure();
        }

        if (destination === 'clipboard') {
            try {
                const method = await clipboard.write(generated.content);
                const message = describeCopy(entriesLabel, method);
                if (method === undefined) {
                    prompts.outro(`${message}${formatSuccessFooter()}`);
                } else {
                    // An unconfirmed copy is a caveat: show it aligned under the prompt gutter.
                    prompts.warn(message);
                    prompts.outro(formatSuccessFooter().trimStart());
                }
                return 0;
            } catch (error) {
                if (!(error instanceof ClipboardUnavailableError)) {
                    throw error;
                }
                prompts.error(error.summary);
            }

            const fallback = await prompts.chooseCopyFallback();
            if (isCancelled(fallback) || fallback === 'cancel') {
                prompts.cancel('Operation cancelled.');
                return 0;
            }
            if (fallback === 'print') {
                return printStructure();
            }
        }

        const requestedOutput = await answer(
            prompts.enterOutputPath(
                path.join(cwd, `folder-structure.${options.format === 'text' ? 'txt' : 'json'}`),
            ),
        );

        const result = await exportStructure(
            fileSystem,
            requestedOutput.trim(),
            cwd,
            generated.content,
            async (filePath) => {
                const confirmation = await prompts.confirmOverwrite(filePath);
                if (isCancelled(confirmation)) {
                    return false;
                }
                return confirmation;
            },
        );

        if (result === 'cancelled') {
            prompts.cancel('Export cancelled; the existing file was not changed.');
            return 0;
        }

        prompts.outro(
            `Exported ${entriesLabel} to ${result}.${destination === 'clipboard' ? ` View it with: cat ${JSON.stringify(result)}` : ''}${formatSuccessFooter()}`,
        );
        return 0;
    } catch (error) {
        if (error instanceof PromptCancelled) {
            prompts.cancel('Operation cancelled.');
            return 0;
        }
        prompts.error(formatCommandError(error));
        return 1;
    }
}

/**
 * Gets a valid structure from the clipboard, the user's editor, or a file. Anything that
 * cannot be used is explained and the user can fix it or choose another source.
 */
async function collectStructure(dependencies: CliDependencies): Promise<FolderStructure> {
    const { fileSystem, clipboard, prompts, cwd } = dependencies;
    const editor = dependencies.editor ?? systemEditor;

    // Returns the text the user saved, or undefined when there is nothing to use.
    const editText = async (
        structure: string,
        problem?: InvalidStructure,
    ): Promise<string | undefined> => {
        const instructions = editor.describe();
        try {
            const saved = await editor.edit(buildEditorText(structure, { instructions, problem }));
            const text = stripEditorComments(saved);
            if (text.trim() === '') {
                prompts.warn(
                    'Nothing was entered. If your editor opens in a separate window, set EDITOR to a command that waits for it to close, for example: EDITOR="code --wait"',
                );
                return undefined;
            }
            return text;
        } catch (error) {
            if (error instanceof EditorUnavailableError) {
                prompts.error(error.message);
                return undefined;
            }
            throw error;
        }
    };

    const readClipboardText = async (): Promise<string | undefined> => {
        try {
            const text = (await clipboard.read?.()) ?? '';
            if (text.trim() === '') {
                prompts.warn('The clipboard has no text.');
                return undefined;
            }
            return text;
        } catch (error) {
            prompts.error(
                error instanceof Error ? error.message : 'The clipboard could not be read.',
            );
            return undefined;
        }
    };

    for (;;) {
        const source = await answer(
            prompts.chooseStructureSource({ clipboard: clipboard.canRead?.() === true }),
        );
        let text: string | undefined;
        if (source === 'file') {
            const filePath = await answer(prompts.enterStructurePath(path.join(cwd, path.sep)));
            text = await readStructureText(fileSystem, cwd, filePath);
        } else {
            text = source === 'clipboard' ? await readClipboardText() : await editText('');
        }
        while (text !== undefined) {
            const result = parseStructureInput(text);
            if (result.ok) {
                return result.structure;
            }
            prompts.error(formatStructureProblem(result));
            if ((await answer(prompts.chooseInvalidStructureAction())) === 'cancel') {
                throw new PromptCancelled();
            }
            text = await editText(text, result);
        }
    }
}

async function runStructureCreation(dependencies: CliDependencies): Promise<number> {
    const { fileSystem, prompts, cwd } = dependencies;
    const structure = await collectStructure(dependencies);
    const destinationResult = await answer(prompts.enterDestinationDirectory(cwd));
    const destination = path.resolve(cwd, destinationResult.trim() || cwd);
    const plan = await planCreation(fileSystem, destination, structure);
    const summary = creationSummary(plan.entries, plan.conflicts.length);
    prompts.showPreview(createBoundedPreview(formatCreationPreview(plan.entries)), summary);

    let conflictResolution: 'replace' | 'skip' | 'cancel' = 'skip';
    if (plan.conflicts.length > 0) {
        const choice = await prompts.chooseFileConflictResolution(plan.conflicts.length);
        if (isCancelled(choice) || choice === 'cancel') {
            prompts.cancel('Structure creation cancelled; no changes were made.');
            return 0;
        }
        conflictResolution = choice;
    }

    const confirmation = await prompts.confirmStructureCreation(
        conflictResolution === 'replace' && plan.conflicts.length > 0
            ? `${summary}. ${plan.conflicts.length} existing regular file(s) will be emptied.`
            : summary,
    );
    if (isCancelled(confirmation) || !confirmation) {
        prompts.cancel('Structure creation cancelled; no changes were made.');
        return 0;
    }

    const result = await createAllOrNothing(fileSystem, plan, conflictResolution);
    prompts.outro(`${formatCreationResult(result)}${formatSuccessFooter()}`);
    return 0;
}

export async function runExecutable(options: RunExecutableOptions = {}): Promise<number> {
    const argv = options.argv ?? process.argv.slice(2);
    const stdout = options.stdout ?? ((text: string) => void process.stdout.write(text));
    const stderr = options.stderr ?? ((text: string) => void process.stderr.write(text));
    let command: ParsedCliArguments;
    try {
        command = parseCliArguments(argv);
    } catch (error) {
        await stderr(
            `${error instanceof CliArgumentError ? error.message : formatCommandError(error)}\nUse --help to see available commands and options.\n`,
        );
        return 2;
    }

    if (command.kind === 'version') {
        const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
        await stdout(`${(JSON.parse(manifest) as { version: string }).version}\n`);
        return 0;
    }

    if (command.kind === 'help') {
        await stdout(formatCliHelp(command.command));
        return 0;
    }

    const dependencies: ExecutableDependencies =
        options.dependencies ??
        ({
            fileSystem: new NodeFileSystemAdapter(),
            clipboard: systemClipboard,
            cwd: process.cwd(),
        } satisfies ExecutableDependencies);

    if (command.kind !== 'interactive') {
        return runDirectCommand(command, dependencies, stdout, stderr);
    }

    const stdinIsTTY = options.stdinIsTTY ?? process.stdin.isTTY === true;
    const stdoutIsTTY = options.stdoutIsTTY ?? process.stdout.isTTY === true;
    if (!stdinIsTTY || !stdoutIsTTY) {
        await stderr(
            'No command was provided and interactive mode requires a TTY. Use --help to see available commands.\n',
        );
        return 2;
    }

    return runCli({
        ...dependencies,
        prompts: dependencies.prompts ?? createCliPrompts(),
    });
}
