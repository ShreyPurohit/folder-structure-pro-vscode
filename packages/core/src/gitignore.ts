import ignore from 'ignore';
import type { FolderPath, FolderStructureFileSystem } from './filesystem.js';

/** Whether `.gitignore` rules skip an entry. Paths are relative to the scanned directory. */
export type GitignoreFilter = (relativePath: string) => boolean;

/**
 * The directories whose .gitignore applies to `scanRoot`, outermost first and ending with
 * `scanRoot`: from the root of its Git repository or, outside one, from `workspaceRoot`.
 * With neither, only `scanRoot` itself.
 */
async function directoriesWithRules(
    fileSystem: FolderStructureFileSystem,
    scanRoot: FolderPath,
    workspaceRoot: FolderPath | undefined,
): Promise<FolderPath[]> {
    const directories: FolderPath[] = [];
    let upToWorkspace: number | undefined;
    for (
        let directory: FolderPath | undefined = scanRoot;
        directory;
        directory = fileSystem.parent(directory)
    ) {
        directories.unshift(directory);
        try {
            if (await fileSystem.exists(fileSystem.joinChild(directory, '.git'))) {
                return directories;
            }
        } catch {
            // A directory above that cannot be inspected must not stop the scan.
        }
        if (
            workspaceRoot &&
            upToWorkspace === undefined &&
            fileSystem.relative(workspaceRoot, directory) === ''
        ) {
            upToWorkspace = directories.length;
        }
    }
    return directories.slice(-(upToWorkspace ?? 1));
}

async function readRules(
    fileSystem: FolderStructureFileSystem,
    directory: FolderPath,
): Promise<string[]> {
    const path = fileSystem.joinChild(directory, '.gitignore');
    if (!(await fileSystem.exists(path))) {
        return [];
    }
    return (await fileSystem.readText(path))
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .filter((line) => line.trim() && !line.startsWith('#'));
}

/**
 * Rewrites a rule of the .gitignore in `directory` so that it means the same in a .gitignore
 * at the top. Undefined when the rule matches nothing.
 */
function rebaseRule(rule: string, directory: readonly string[]): string | undefined {
    if (directory.length === 0) {
        return rule;
    }
    const negation = rule.startsWith('!') ? '!' : '';
    // Git drops trailing spaces unless they are escaped.
    const pattern = rule.slice(negation.length).replace(/(?<!\\)\s+$/, '');
    const body = pattern.replace(/^\//, '');
    if (!body) {
        return undefined;
    }
    // A slash anywhere but at the end ties a pattern to its own directory.
    const isAnchored = /\/./.test(pattern);
    const prefix = directory.map((name) => name.replace(/[\\*?[\]\s]/g, '\\$&')).join('/');
    return `${negation}/${prefix}/${isAnchored ? '' : '**/'}${body}`;
}

/**
 * Reads the .gitignore files from the repository root down to `scanRoot`. They share one
 * matcher, so a deeper file overrides a higher one, as in Git. Files below `scanRoot` are not
 * read.
 */
export async function loadGitignore(
    fileSystem: FolderStructureFileSystem,
    scanRoot: FolderPath,
    workspaceRoot: FolderPath | undefined,
): Promise<GitignoreFilter> {
    const directories = await directoriesWithRules(fileSystem, scanRoot, workspaceRoot);
    const names = directories.slice(1).map((directory) => fileSystem.basename(directory));
    const matcher = ignore();
    for (const [depth, directory] of directories.slice(0, -1).entries()) {
        const parents = names.slice(0, depth);
        for (const rule of await readRules(fileSystem, directory)) {
            matcher.add(rebaseRule(rule, parents) ?? []);
        }
    }

    const ownRules = await readRules(fileSystem, scanRoot);
    const prefix = names.map((name) => `${name}/`).join('');
    if (prefix && matcher.ignores(prefix)) {
        // The user chose an ignored folder, such as dist. The rules above would hide all of it.
        const ownMatcher = ignore().add(ownRules);
        return (relativePath) => ownMatcher.ignores(relativePath);
    }
    for (const rule of ownRules) {
        matcher.add(rebaseRule(rule, names) ?? []);
    }
    return (relativePath) => matcher.ignores(prefix + relativePath);
}
