import ignore from 'ignore';
import {
    FolderFileSystemError,
    type EntryMetadata,
    type FolderPath,
    type FolderStructureFileSystem,
} from './filesystem.js';
import { addDirectory, addFile, type FolderStructure } from './folderStructure.js';
import { loadGitignore } from './gitignore.js';

export interface FolderStructureTraversalOptions {
    /** Always win over .gitignore: no rule there can bring an excluded entry back. */
    ignorePatterns: string[];
    /** Applies the .gitignore files from the repository root down to the scanned directory. */
    respectGitignore: boolean;
    /** Where to start reading .gitignore files when the directory is not in a repository. */
    workspaceRoot?: FolderPath;
    includeHidden?: boolean;
    maxDepth?: number;
}

type TraversalEntryKind = 'directory' | 'file' | 'symlink' | 'unknown';

function classifyEntry(metadata: EntryMetadata): TraversalEntryKind {
    if (metadata.kind === 'symlink' || metadata.symlink === 'resolved-as-symlink') {
        return 'symlink';
    }
    if (metadata.symlink !== 'not-a-symlink') {
        return 'unknown';
    }
    if (metadata.kind === 'directory' || metadata.kind === 'file') {
        return metadata.kind;
    }
    return 'unknown';
}

function validateOptions(options: FolderStructureTraversalOptions): void {
    if (
        options.maxDepth !== undefined &&
        (!Number.isInteger(options.maxDepth) || options.maxDepth < 0)
    ) {
        throw new RangeError('maxDepth must be a non-negative integer.');
    }
}

export async function traverseFolderStructure(
    fileSystem: FolderStructureFileSystem,
    rootPath: FolderPath,
    options: FolderStructureTraversalOptions,
): Promise<FolderStructure> {
    validateOptions(options);

    // A linked root is followed, because the user chose it. Links inside it are not.
    const rootKind = classifyEntry(await fileSystem.lstat(rootPath));
    if (rootKind !== 'directory' && rootKind !== 'symlink') {
        throw new FolderFileSystemError(
            'NOT_DIRECTORY',
            'Traversal root must be a known directory.',
        );
    }

    const excluded = ignore().add(options.ignorePatterns);
    const gitignored = options.respectGitignore
        ? await loadGitignore(fileSystem, rootPath, options.workspaceRoot)
        : () => false;
    const rootName = fileSystem.basename(rootPath);

    const visit = async (directoryPath: FolderPath, depth: number): Promise<FolderStructure> => {
        const structure: FolderStructure = {};
        if (options.maxDepth === depth) {
            return structure;
        }

        const entries = await fileSystem.readDirectory(directoryPath);
        for (const entry of entries) {
            if (!options.includeHidden && entry.name.startsWith('.')) {
                continue;
            }

            const kind = classifyEntry(entry.metadata);
            if (kind === 'unknown') {
                continue;
            }

            const childPath = fileSystem.joinChild(directoryPath, entry.name);
            const relativePath = fileSystem.relative(rootPath, childPath);
            const ignorePath = kind === 'directory' ? `${relativePath}/` : relativePath;
            if (excluded.ignores(ignorePath) || gitignored(ignorePath)) {
                continue;
            }

            if (kind === 'directory') {
                const childStructure =
                    options.maxDepth !== undefined && depth + 1 >= options.maxDepth
                        ? {}
                        : await visit(childPath, depth + 1);
                addDirectory(structure, entry.name, childStructure);
            } else {
                addFile(structure, entry.name);
            }
        }

        return structure;
    };

    return { [rootName]: await visit(rootPath, 0) };
}
