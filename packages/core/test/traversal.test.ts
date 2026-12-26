import { beforeEach, describe, expect, it } from 'vitest';
import {
    FolderFileSystemError,
    type DirectoryEntry,
    type EntryMetadata,
    type FolderPath,
    type FolderStructureFileSystem,
    formatJson,
    formatPlainText,
    traverseFolderStructure,
} from '../src/index.js';

const rootPath = '/workspace/project' as FolderPath;
const directory: EntryMetadata = { kind: 'directory', symlink: 'not-a-symlink' };
const file: EntryMetadata = { kind: 'file', symlink: 'not-a-symlink' };
const symlink: EntryMetadata = { kind: 'symlink', symlink: 'resolved-as-symlink' };
const unknown: EntryMetadata = { kind: 'unknown', symlink: 'unknown' };

function entry(name: string, metadata: EntryMetadata): DirectoryEntry {
    return { name, metadata };
}

class MemoryFileSystem implements FolderStructureFileSystem {
    directories = new Map<string, DirectoryEntry[]>();
    files = new Map<string, string>();
    errors = new Map<string, FolderFileSystemError>();

    async readDirectory(path: FolderPath): Promise<DirectoryEntry[]> {
        this.throwIfError(path);
        const entries = this.directories.get(path);
        if (!entries) {
            throw new FolderFileSystemError('NOT_DIRECTORY', `Not a directory: ${path}`);
        }
        return entries;
    }

    async readText(path: FolderPath): Promise<string> {
        this.throwIfError(path);
        const content = this.files.get(path);
        if (content === undefined) {
            throw new FolderFileSystemError('NOT_FOUND', `Not found: ${path}`);
        }
        return content;
    }

    async lstat(path: FolderPath): Promise<EntryMetadata> {
        this.throwIfError(path);
        if (this.directories.has(path)) {
            return directory;
        }
        if (this.files.has(path)) {
            return file;
        }
        throw new FolderFileSystemError('NOT_FOUND', `Not found: ${path}`);
    }

    async exists(path: FolderPath): Promise<boolean> {
        try {
            await this.lstat(path);
            return true;
        } catch (error) {
            if (error instanceof FolderFileSystemError && error.code === 'NOT_FOUND') {
                return false;
            }
            throw error;
        }
    }

    async createDirectory(): Promise<void> {}

    async writeText(): Promise<void> {}

    /** Adds files and the directories that contain them. A path ending in "/" is a directory. */
    addTree(files: Record<string, string>): void {
        for (const [path, content] of Object.entries(files)) {
            const segments = path.split('/').slice(1);
            const isFile = segments[segments.length - 1] !== '';
            let parent = '';
            segments.forEach((name, index) => {
                if (!name) {
                    return;
                }
                const current = `${parent}/${name}`;
                const metadata = isFile && index === segments.length - 1 ? file : directory;
                const siblings = this.directories.get(parent || '/') ?? [];
                if (!siblings.some((sibling) => sibling.name === name)) {
                    siblings.push(entry(name, metadata));
                }
                this.directories.set(parent || '/', siblings);
                if (metadata === file) {
                    this.files.set(current, content);
                } else if (!this.directories.has(current)) {
                    this.directories.set(current, []);
                }
                parent = current;
            });
        }
    }

    parent(path: FolderPath): FolderPath | undefined {
        return path === '/'
            ? undefined
            : ((path.slice(0, path.lastIndexOf('/')) || '/') as FolderPath);
    }

    joinChild(parent: FolderPath, name: string): FolderPath {
        return `${parent.replace(/\/+$/, '')}/${name}` as FolderPath;
    }

    relative(base: FolderPath, path: FolderPath): string {
        if (base === path) {
            return '';
        }
        const prefix = `${base.replace(/\/+$/, '')}/`;
        if (!path.startsWith(prefix)) {
            throw new FolderFileSystemError('INVALID_PATH', 'Path is outside the root.');
        }
        return path.slice(prefix.length);
    }

    basename(path: FolderPath): string {
        return path.split('/').filter(Boolean).pop() ?? path;
    }

    private throwIfError(path: FolderPath): void {
        const error = this.errors.get(path);
        if (error) {
            throw error;
        }
    }
}

class RootMetadataFileSystem extends MemoryFileSystem {
    constructor(private readonly rootMetadata: EntryMetadata) {
        super();
    }

    override async lstat(path: FolderPath): Promise<EntryMetadata> {
        if (path === rootPath) {
            return this.rootMetadata;
        }
        return super.lstat(path);
    }
}

function createFileSystem(): MemoryFileSystem {
    const fileSystem = new MemoryFileSystem();
    fileSystem.directories.set(rootPath, []);
    return fileSystem;
}

const defaultOptions = {
    ignorePatterns: [] as string[],
    respectGitignore: true,
};

describe('traverseFolderStructure', () => {
    let fileSystem: MemoryFileSystem;

    beforeEach(() => {
        fileSystem = createFileSystem();
    });

    it('recursively converts files and directories while preserving provider order', async () => {
        fileSystem.directories.set(rootPath, [
            entry('src', directory),
            entry('README', file),
            entry('package.json', file),
            entry('package.lock', file),
            entry('empty', directory),
        ]);
        fileSystem.directories.set('/workspace/project/src' as FolderPath, [
            entry('index.ts', file),
        ]);
        fileSystem.directories.set('/workspace/project/empty' as FolderPath, []);

        const structure = await traverseFolderStructure(fileSystem, rootPath, defaultOptions);
        const project = structure.project;
        if (project === null || typeof project !== 'object' || Array.isArray(project)) {
            throw new Error('Expected the project root to be a directory.');
        }
        expect(Object.keys(project)).toEqual(['src', 'README', 'package', 'empty']);
        expect(structure).toEqual({
            project: {
                src: { index: 'ts' },
                README: 'file',
                package: ['json', 'lock'],
                empty: {},
            },
        });
    });

    it('handles multiple root entries and empty root directories', async () => {
        fileSystem.directories.set(rootPath, [
            entry('first', directory),
            entry('second.txt', file),
        ]);
        fileSystem.directories.set('/workspace/project/first' as FolderPath, []);

        await expect(
            traverseFolderStructure(fileSystem, rootPath, defaultOptions),
        ).resolves.toEqual({ project: { first: {}, second: 'txt' } });

        fileSystem.directories.set(rootPath, []);
        await expect(
            traverseFolderStructure(fileSystem, rootPath, defaultOptions),
        ).resolves.toEqual({ project: {} });
    });

    it('preserves a file named __proto__ through formatting and JSON serialization', async () => {
        fileSystem.directories.set(rootPath, [entry('__proto__', file)]);

        const structure = await traverseFolderStructure(fileSystem, rootPath, defaultOptions);
        const project = structure.project;
        if (project === null || typeof project !== 'object' || Array.isArray(project)) {
            throw new Error('Expected the project root to be a directory.');
        }

        expect(Object.getPrototypeOf(project)).toBe(Object.prototype);
        expect(Object.prototype.hasOwnProperty.call(project, '__proto__')).toBe(true);
        expect(Object.getOwnPropertyDescriptor(project, '__proto__')?.enumerable).toBe(true);
        expect(formatPlainText(structure)).toContain('__proto__');

        const serializedProject = (
            JSON.parse(formatJson(structure)) as Record<string, Record<string, unknown>>
        ).project;
        expect(Object.prototype.hasOwnProperty.call(serializedProject, '__proto__')).toBe(true);
        expect(serializedProject['__proto__']).toBe('file');
    });

    it('preserves a directory named __proto__ through formatting and JSON serialization', async () => {
        fileSystem.directories.set(rootPath, [entry('__proto__', directory)]);
        fileSystem.directories.set('/workspace/project/__proto__' as FolderPath, [
            entry('nested.txt', file),
        ]);

        const structure = await traverseFolderStructure(fileSystem, rootPath, defaultOptions);
        const project = structure.project;
        if (project === null || typeof project !== 'object' || Array.isArray(project)) {
            throw new Error('Expected the project root to be a directory.');
        }

        expect(Object.getPrototypeOf(project)).toBe(Object.prototype);
        expect(Object.prototype.hasOwnProperty.call(project, '__proto__')).toBe(true);
        expect(Object.getOwnPropertyDescriptor(project, '__proto__')?.enumerable).toBe(true);

        const protoDirectory = project['__proto__'];
        if (
            protoDirectory === null ||
            typeof protoDirectory !== 'object' ||
            Array.isArray(protoDirectory)
        ) {
            throw new Error('Expected __proto__ to be represented as a directory.');
        }
        expect(Object.getPrototypeOf(protoDirectory)).toBe(Object.prototype);
        expect(Object.prototype.hasOwnProperty.call(protoDirectory, 'nested')).toBe(true);
        expect(formatPlainText(structure)).toContain('__proto__/');
        expect(formatPlainText(structure)).toContain('nested.txt');

        const serializedProject = (
            JSON.parse(formatJson(structure)) as Record<string, Record<string, unknown>>
        ).project;
        expect(Object.prototype.hasOwnProperty.call(serializedProject, '__proto__')).toBe(true);
        expect(serializedProject['__proto__']).toEqual({ nested: 'txt' });
    });

    it('excludes hidden entries by default and lets explicit patterns remain active', async () => {
        fileSystem.directories.set(rootPath, [
            entry('.private', directory),
            entry('.env', file),
            entry('visible.txt', file),
        ]);

        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                includeHidden: true,
                ignorePatterns: ['.*'],
            }),
        ).resolves.toEqual({ project: { visible: 'txt' } });
    });

    it('applies configured ignore patterns to files and directories', async () => {
        fileSystem.directories.set(rootPath, [
            entry('node_modules', directory),
            entry('keep', directory),
            entry('secret.txt', file),
        ]);
        fileSystem.directories.set('/workspace/project/node_modules' as FolderPath, [
            entry('dep.js', file),
        ]);
        fileSystem.directories.set('/workspace/project/keep' as FolderPath, []);

        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                ignorePatterns: ['node_modules', 'secret.txt'],
            }),
        ).resolves.toEqual({ project: { keep: {} } });
    });

    it('loads the .gitignore of the scanned folder and matches directory-specific patterns', async () => {
        fileSystem.directories.set(rootPath, [
            entry('build', directory),
            entry('src', directory),
            entry('keep.log', file),
        ]);
        fileSystem.directories.set('/workspace/project/build' as FolderPath, [
            entry('bundle.js', file),
        ]);
        fileSystem.directories.set('/workspace/project/src' as FolderPath, [
            entry('build', directory),
            entry('main.ts', file),
        ]);
        fileSystem.directories.set('/workspace/project/src/build' as FolderPath, []);
        fileSystem.files.set('/workspace/project/.gitignore' as FolderPath, 'build/\n*.log\n');

        await expect(
            traverseFolderStructure(fileSystem, rootPath, defaultOptions),
        ).resolves.toEqual({ project: { src: { main: 'ts' } } });
    });

    it('propagates errors while checking or reading the root .gitignore', async () => {
        const failure = new FolderFileSystemError(
            'PERMISSION_DENIED',
            'Unable to inspect .gitignore.',
        );
        fileSystem.errors.set('/workspace/project/.gitignore' as FolderPath, failure);

        await expect(traverseFolderStructure(fileSystem, rootPath, defaultOptions)).rejects.toBe(
            failure,
        );
    });

    it('applies configured patterns together with .gitignore patterns', async () => {
        fileSystem.directories.set(rootPath, [
            entry('configured.txt', file),
            entry('gitignored.txt', file),
            entry('kept.txt', file),
        ]);
        fileSystem.files.set('/workspace/project/.gitignore' as FolderPath, 'gitignored.txt\n');

        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                ignorePatterns: ['configured.txt'],
            }),
        ).resolves.toEqual({ project: { kept: 'txt' } });
    });

    it('never lets .gitignore bring back what the caller excluded', async () => {
        fileSystem.addTree({
            '/workspace/project/.gitignore': '*\n!*/\n!*.js\n',
            '/workspace/project/node_modules/pkg/a.js': '',
            '/workspace/project/dist/x.js': '',
            '/workspace/project/src/main.js': '',
            '/workspace/project/src/notes.txt': '',
        });

        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                ignorePatterns: ['node_modules', 'dist'],
            }),
        ).resolves.toEqual({ project: { src: { main: 'js' } } });
    });

    describe('.gitignore files above the scanned folder', () => {
        const web = '/repo/packages/web' as FolderPath;
        const scan = (files: Record<string, string>, options = {}) => {
            fileSystem.addTree(files);
            return traverseFolderStructure(fileSystem, web, { ...defaultOptions, ...options });
        };

        it('applies them up to the repository root, and no further', async () => {
            await expect(
                scan({
                    '/.gitignore': 'index.ts\n',
                    '/repo/.git/HEAD': '',
                    '/repo/.gitignore': 'dist/\r\n/packages/web/secret.txt\r\n/index.ts\r\n',
                    '/repo/packages/.gitignore': '*.log\n/dist-only-here\n',
                    '/repo/packages/web/index.ts': '',
                    '/repo/packages/web/secret.txt': '',
                    '/repo/packages/web/debug.log': '',
                    '/repo/packages/web/dist-only-here': '',
                    '/repo/packages/web/dist/bundle.js': '',
                    '/repo/packages/web/src/dist/bundle.js': '',
                    '/repo/packages/web/src/deep.log': '',
                }),
            ).resolves.toEqual({
                web: { index: 'ts', 'dist-only-here': 'file', src: {} },
            });
        });

        it('lets a deeper file override a higher one, as Git does', async () => {
            await expect(
                scan({
                    '/repo/.git/HEAD': '',
                    '/repo/.gitignore': 'build/\n*.log\n',
                    '/repo/packages/web/.gitignore': '!build/\n!keep.log\n',
                    '/repo/packages/web/build/a.js': '',
                    '/repo/packages/web/keep.log': '',
                    '/repo/packages/web/drop.log': '',
                }),
            ).resolves.toEqual({ web: { build: { a: 'js' }, keep: 'log' } });
        });

        it('treats a .git file, as in a submodule or worktree, as a repository root', async () => {
            await expect(
                scan({
                    '/repo/.git/HEAD': '',
                    '/repo/.gitignore': '*.ts\n',
                    '/repo/packages/web/.git': 'gitdir: elsewhere',
                    '/repo/packages/web/index.ts': '',
                }),
            ).resolves.toEqual({ web: { index: 'ts' } });
        });

        it('shows an ignored folder that was chosen on purpose, using its own rules', async () => {
            await expect(
                scan({
                    '/repo/.git/HEAD': '',
                    '/repo/.gitignore': 'packages/\n',
                    '/repo/packages/web/.gitignore': '*.map\n',
                    '/repo/packages/web/bundle.js': '',
                    '/repo/packages/web/source.map': '',
                }),
            ).resolves.toEqual({ web: { bundle: 'js' } });
        });

        it('handles folder names that look like patterns', async () => {
            const odd = '/repo/[a]!b' as FolderPath;
            fileSystem.addTree({
                '/repo/.git/HEAD': '',
                '/repo/[a]!b/.gitignore': '/top.txt\n*.log\n/\n!\n',
                '/repo/[a]!b/top.txt': '',
                '/repo/[a]!b/x/top.txt': '',
                '/repo/[a]!b/x/y.log': '',
            });
            await expect(traverseFolderStructure(fileSystem, odd, defaultOptions)).resolves.toEqual(
                { '[a]!b': { x: { top: 'txt' } } },
            );
        });

        it('without a repository, reads only the scanned folder or up to the workspace', async () => {
            const files = {
                '/.gitignore': 'index.ts\n',
                '/repo/.gitignore': 'dist/\n',
                '/repo/packages/web/index.ts': '',
                '/repo/packages/web/dist/bundle.js': '',
            };
            await expect(scan(files)).resolves.toEqual({
                web: { index: 'ts', dist: { bundle: 'js' } },
            });
            await expect(scan(files, { workspaceRoot: '/repo' })).resolves.toEqual({
                web: { index: 'ts' },
            });
        });

        it('ignores them all when .gitignore is not respected', async () => {
            await expect(
                scan(
                    {
                        '/repo/.git/HEAD': '',
                        '/repo/.gitignore': 'dist/\n',
                        '/repo/packages/web/dist/bundle.js': '',
                    },
                    { respectGitignore: false },
                ),
            ).resolves.toEqual({ web: { dist: { bundle: 'js' } } });
        });

        it('still scans when a folder above cannot be inspected', async () => {
            fileSystem.errors.set(
                '/repo/.git',
                new FolderFileSystemError('PERMISSION_DENIED', 'No access.'),
            );
            await expect(scan({ '/repo/packages/web/index.ts': '' })).resolves.toEqual({
                web: { index: 'ts' },
            });
        });
    });

    it('applies depth limits at the root and child boundary', async () => {
        fileSystem.directories.set(rootPath, [entry('src', directory), entry('root.txt', file)]);
        fileSystem.directories.set('/workspace/project/src' as FolderPath, [
            entry('deep', directory),
            entry('index.ts', file),
        ]);
        fileSystem.directories.set('/workspace/project/src/deep' as FolderPath, [
            entry('leaf.txt', file),
        ]);

        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                maxDepth: 0,
            }),
        ).resolves.toEqual({ project: {} });
        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                maxDepth: 1,
            }),
        ).resolves.toEqual({ project: { src: {}, root: 'txt' } });
        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                maxDepth: 2,
            }),
        ).resolves.toEqual({ project: { src: { deep: {}, index: 'ts' }, root: 'txt' } });
    });

    it('does not traverse known symlinks and skips unknown metadata', async () => {
        fileSystem.directories.set(rootPath, [
            entry('linked-dir', symlink),
            entry('ambiguous', unknown),
            entry('ordinary.txt', file),
        ]);

        await expect(
            traverseFolderStructure(fileSystem, rootPath, defaultOptions),
        ).resolves.toEqual({ project: { 'linked-dir': 'file', ordinary: 'txt' } });
    });

    it('propagates filesystem failures during traversal', async () => {
        const failure = new FolderFileSystemError(
            'PERMISSION_DENIED',
            'Unable to read a child directory.',
        );
        fileSystem.directories.set(rootPath, [entry('restricted', directory)]);
        fileSystem.errors.set('/workspace/project/restricted' as FolderPath, failure);

        await expect(traverseFolderStructure(fileSystem, rootPath, defaultOptions)).rejects.toBe(
            failure,
        );
    });

    it('follows a linked root, and rejects an unknown one', async () => {
        const unknownRoot = new RootMetadataFileSystem(unknown);
        await expect(
            traverseFolderStructure(unknownRoot, rootPath, defaultOptions),
        ).rejects.toMatchObject({ code: 'NOT_DIRECTORY' });

        const symlinkRoot = new RootMetadataFileSystem(symlink);
        symlinkRoot.directories.set(rootPath, [entry('a.txt', file), entry('inner', symlink)]);
        await expect(
            traverseFolderStructure(symlinkRoot, rootPath, defaultOptions),
        ).resolves.toEqual({ project: { a: 'txt', inner: 'file' } });
    });

    it('rejects invalid depth values', async () => {
        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                maxDepth: -1,
            }),
        ).rejects.toThrow(RangeError);
        await expect(
            traverseFolderStructure(fileSystem, rootPath, {
                ...defaultOptions,
                maxDepth: 1.5,
            }),
        ).rejects.toThrow(RangeError);
    });
});
