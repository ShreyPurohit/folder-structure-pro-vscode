import { describe, expect, it } from 'vitest';
import {
    fileLeafToFileNames,
    parsePlainTextToStructure,
    type FileLeaf,
    type FolderStructure,
} from '../src/index.js';

function getDirectory(structure: FolderStructure, name: string): FolderStructure {
    const value = structure[name];
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Expected "${name}" to be a directory`);
    }
    return value;
}

describe('parsePlainTextToStructure', () => {
    it('parses an unindented tree with nested directories and multiple file extensions', () => {
        const result = parsePlainTextToStructure(`Directory structure:
└── app/
    ├── README
    ├── package.json
    ├── package.lock
    └── empty/`);

        expect(result.invalidLines).toEqual([]);
        expect(result.structure).toEqual({
            app: {
                README: 'file',
                package: ['json', 'lock'],
                empty: {},
            },
        });
    });

    it('supports multiple roots and decorative separator lines in provider order', () => {
        const result = parsePlainTextToStructure(`Directory structure:
├── user-service/
│   └── package.json
│
├── order-service/
│   └── package.json
└── docker-compose.yml`);

        expect(result.invalidLines).toEqual([]);
        expect(Object.keys(result.structure)).toEqual([
            'user-service',
            'order-service',
            'docker-compose',
        ]);
        expect(result.structure['docker-compose']).toBe('yml');
    });

    it('reads the first line like any other', () => {
        const result = parsePlainTextToStructure(`├── first.ts
└── second.ts`);

        expect(result.invalidLines).toEqual([]);
        expect(result.structure).toEqual({ first: 'ts', second: 'ts' });
    });

    it('preserves an initial one-level indentation offset beneath the heading', () => {
        const result = parsePlainTextToStructure(`Directory structure:
    └── app/
        └── index.ts`);

        expect(result.invalidLines).toEqual([]);
        expect(result.structure).toEqual({ app: { index: 'ts' } });
    });

    it('ignores blank and repeated header lines before establishing the baseline', () => {
        const result = parsePlainTextToStructure(`Directory structure:

Directory structure:
    └── app/
        └── index.ts`);

        expect(result.invalidLines).toEqual([]);
        expect(result.structure).toEqual({ app: { index: 'ts' } });
    });

    it.each([
        { label: 'two levels', indentation: '        ' },
        { label: 'several levels', indentation: '                    ' },
    ])('rejects a first valid entry indented by $label', ({ indentation }) => {
        const result = parsePlainTextToStructure(
            `Directory structure:\n${indentation}└── invalid.ts\n└── kept.ts`,
        );

        expect(result.invalidLines).toEqual([2]);
        expect(result.structure).toEqual({ kept: 'ts' });
    });

    it('does not establish the baseline from an invalid connector line', () => {
        const result = parsePlainTextToStructure(`Directory structure:
    ├──
    └── app/
        └── index.ts`);

        expect(result.invalidLines).toEqual([2]);
        expect(result.structure).toEqual({ app: { index: 'ts' } });
    });

    it('rejects indentation gaps relative to the initial offset', () => {
        const result = parsePlainTextToStructure(`Directory structure:
    └── app/
            ├── skipped.ts
        └── index.ts`);

        expect(result.invalidLines).toEqual([3]);
        expect(result.structure).toEqual({ app: { index: 'ts' } });
    });

    it('reports indentation gaps and malformed connector lines', () => {
        const result = parsePlainTextToStructure(`Directory structure:
└── app/
        └── skipped-level.ts
│   │   │   └── deep.ts
├── `);

        expect(result.invalidLines).toEqual([3, 4, 5]);
    });

    it('preserves directory/file collisions and inline-comment behavior', () => {
        const result = parsePlainTextToStructure(`Directory structure:
└── my-app/
    ├── app/
    │   └── index.ts
    ├── app.json
    ├── commands/  # source commands
    │   └── file#name.ts`);

        expect(result.invalidLines).toEqual([]);
        const root = getDirectory(result.structure, 'my-app');
        expect(root.app).toEqual({ index: 'ts' });
        expect(root['app.json']).toBeNull();
        expect(getDirectory(root, 'commands')['file#name']).toBe('ts');
    });

    it('retains the documented truncation of space-prefixed comment markers in names', () => {
        const result = parsePlainTextToStructure(`Directory structure:
└── file #draft.ts`);

        expect(result.structure).toEqual({ file: 'file' });
    });

    describe('output of the tree command', () => {
        it('reads Linux and macOS output, with its non-breaking spaces and no slashes', () => {
            const result = parsePlainTextToStructure(
                [
                    '.',
                    '├── Makefile',
                    '├── my app',
                    '│\u00a0\u00a0 ├── b.txt',
                    '│\u00a0\u00a0 └── src',
                    '│\u00a0\u00a0     └── a.ts',
                    '└── z.md',
                    '',
                    '3 directories, 4 files',
                    '',
                ].join('\n'),
            );
            expect(result).toEqual({
                structure: {
                    Makefile: 'file',
                    'my app': { b: 'txt', src: { a: 'ts' } },
                    z: 'md',
                },
                invalidLines: [],
            });
        });

        // As printed by tree.com: files have no connector and come before the folders.
        const WINDOWS = [
            'Folder PATH listing for volume Windows',
            'Volume serial number is 78C1-3591',
            'C:.',
            '│   Makefile',
            '│   z.md',
            '│   ',
            '├───empty',
            '└───my app',
            '    │   b.txt',
            '    │   ',
            '    └───src',
            '            a.ts',
            '            ',
        ].join('\n');
        const WINDOWS_STRUCTURE = {
            Makefile: 'file',
            z: 'md',
            empty: {},
            'my app': { b: 'txt', src: { a: 'ts' } },
        };

        it('reads Windows output with /F, also in ASCII', () => {
            const ascii = WINDOWS.replaceAll('│', '|')
                .replaceAll('├───', '+---')
                .replaceAll('└───', '\\---');
            for (const text of [WINDOWS, ascii]) {
                expect(parsePlainTextToStructure(text)).toEqual({
                    structure: WINDOWS_STRUCTURE,
                    invalidLines: [],
                });
            }
        });

        it('reads Windows output copied without its heading, or with the prompt', () => {
            const body = WINDOWS.split('\n').slice(3).join('\n');
            for (const text of [body, `C:\\work>tree /F\n${WINDOWS}`]) {
                expect(parsePlainTextToStructure(text)).toEqual({
                    structure: WINDOWS_STRUCTURE,
                    invalidLines: [],
                });
            }
        });

        it('reads Windows output for folders only, and for files only', () => {
            expect(parsePlainTextToStructure('E:\\WORK\n├───a\n│   └───b\n└───c')).toEqual({
                structure: { a: { b: {} }, c: {} },
                invalidLines: [],
            });
            expect(parsePlainTextToStructure('C:.\n    a.txt\n    b.txt\n')).toEqual({
                structure: { a: 'txt', b: 'txt' },
                invalidLines: [],
            });
        });

        it('keeps files as files in other tools that use the Windows connectors', () => {
            expect(parsePlainTextToStructure('├───src\n│   └───index.ts\n└───a.md')).toEqual({
                structure: { src: { index: 'ts' }, a: 'md' },
                invalidLines: [],
            });
        });
    });

    describe('lines without a connector', () => {
        it('reports them instead of leaving them out', () => {
            const result = parsePlainTextToStructure(
                '├── src/\n│   index.js\n│   app.js\nLICENSE\n└── README.md\nnotes.txt',
            );
            expect(result.invalidLines).toEqual([2, 3, 4, 6]);
        });

        it.each([
            ['my-app/', 'my-app'],
            ['my-app', 'my-app'],
            ['my app/  # the project', 'my app'],
            ['./my-app', 'my-app'],
            ['/home/me/my-app/', 'my-app'],
            ['C:\\work\\my-app', 'my-app'],
        ])('creates a first line like %j as the root folder', (line, name) => {
            for (const indentation of ['', '    ']) {
                const result = parsePlainTextToStructure(
                    `${line}\n${indentation}├── src/\n${indentation}│   └── a.ts\n${indentation}└── b.md`,
                );
                expect(result).toEqual({
                    structure: { [name]: { src: { a: 'ts' }, b: 'md' } },
                    invalidLines: [],
                });
            }
        });

        it('reads several roots, as printed by "tree web api"', () => {
            expect(
                parsePlainTextToStructure('web/\n├── a.ts\n└── b.ts\n\napi/\n└── c.ts').structure,
            ).toEqual({ web: { a: 'ts', b: 'ts' }, api: { c: 'ts' } });
        });

        it('ignores headings, comments, code fences and separators', () => {
            const result = parsePlainTextToStructure(
                [
                    '# My project',
                    'Project structure:',
                    '```text',
                    '├── src/',
                    '│   // the code',
                    '│   └── a.ts',
                    '│',
                    '└── b.ts',
                    '```',
                ].join('\n'),
            );
            expect(result).toEqual({
                structure: { src: { a: 'ts' }, b: 'ts' },
                invalidLines: [],
            });
        });

        it('never drops an entry because it looks like a heading or a path', () => {
            expect(
                parsePlainTextToStructure('├── a.ts\n└── b:\nE:\\elsewhere').invalidLines,
            ).toEqual([3]);
            expect(parsePlainTextToStructure('├── a.ts\n└── b:').structure).toEqual({
                a: 'ts',
                'b:': 'file',
            });
        });

        it('reports a sentence above the tree', () => {
            expect(parsePlainTextToStructure('Here is my tree\n└── a.ts').invalidLines).toEqual([
                1,
            ]);
        });

        it('reports nothing line by line when the text is not a tree at all', () => {
            expect(parsePlainTextToStructure('some words\nmore words')).toEqual({
                structure: {},
                invalidLines: [],
            });
        });
    });

    it('keeps names whose extension would be lost', () => {
        const names = ['foo.file', 'foo.ts', 'foo', 'foo.file.ts', 'end.'];
        const { structure } = parsePlainTextToStructure(names.map((n) => `├── ${n}`).join('\n'));
        const read = Object.entries(structure).flatMap(([name, leaf]) =>
            fileLeafToFileNames(name, leaf as FileLeaf),
        );
        expect(read.sort()).toEqual([...names].sort());
    });

    it('safely parses prototype-named path components', () => {
        const result = parsePlainTextToStructure(`Directory structure:
└── __proto__/
    └── constructor.ts`);

        expect(Object.getPrototypeOf(result.structure)).toBeNull();
        expect(result.structure['__proto__']).toEqual({ constructor: 'ts' });
        expect(Object.prototype).not.toHaveProperty('constructor.ts');
    });
});
