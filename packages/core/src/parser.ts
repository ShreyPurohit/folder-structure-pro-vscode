import {
    addDirectory,
    addFile,
    isDirectoryNode,
    type FolderStructure,
    type TreeNode,
} from './folderStructure.js';

/** One level of indentation. Linux `tree` puts non-breaking spaces after the bar. */
const INDENT = /^(?:[│|][ \u00a0]{3}|[ \u00a0]{4})/;
/** What this tool, `tree` and `tree --charset=ascii` print before a name. */
const CONNECTOR = /^(?:[├└]──|[|`]--)[ \u00a0]/;
/** What Windows `tree` and `tree /A` print before a folder name. */
const WINDOWS_CONNECTOR = /^(?:[├└]───|[+\\]---)/;
/** Anything that suggests a line was meant to be part of a tree. */
const LOOKS_LIKE_TREE = /├|└|\|--|`--|[+\\]---/;
/** The line above the entries in Windows `tree` output, such as "C:." or "E:\WORK". */
const WINDOWS_ROOT = /^(?:[A-Za-z]:|\\\\)[^<>|"*?]*$/;
/** Lines that carry no entry: separators, headings, comments, code fences and totals. */
const DECORATION =
    /^[│|\s]*(?:#(?:\s.*)?|\/\/.*)?$|^\s*Directory structure:|^[^\s│|├└`+\\].*:\s*$|^\s*```\S*\s*$|^\d+ director(?:y|ies)\b|^No subfolders exist/i;

function splitIndentation(line: string): { level: number; rest: string } {
    let level = 0;
    let rest = line;
    while (INDENT.test(rest)) {
        rest = rest.slice(4);
        level++;
    }
    return { level, rest };
}

/** Space-prefixed comment markers remain ambiguous with names such as "file #draft.ts". */
function withoutComment(text: string): string {
    return text.replace(/ +(\/\/|#).*$/, '').trim();
}

export class TreeParser {
    /** Reads a line that has a connector. Null when it has none, or no name after it. */
    static parseLine(line: string): TreeNode | null {
        const { level, rest } = splitIndentation(line);
        const connector = CONNECTOR.exec(rest) ?? WINDOWS_CONNECTOR.exec(rest);
        const name = connector ? withoutComment(rest.slice(connector[0].length)) : '';
        if (!name) {
            return null;
        }
        return {
            name: name.endsWith('/') ? name.slice(0, -1) : name,
            level,
            isDirectory: name.endsWith('/'),
        };
    }
}

/**
 * The folder that a line without a connector names, such as "my-app/", "my-app" or
 * "./my-app". Empty for the current directory, undefined when it is not a folder name.
 */
function rootFolderName(line: string, isFirst: boolean): string | undefined {
    const text = withoutComment(line);
    const isMarked = /[\\/]$/.test(text) || /^\.{1,2}$/.test(text);
    if (/^\s/.test(line) || !(isMarked || (isFirst && !/\s/.test(text)))) {
        return undefined;
    }
    const name =
        text
            .replace(/[\\/]+$/, '')
            .split(/[\\/]/)
            .pop() ?? '';
    return /^(?:\.{1,2}|~|[A-Za-z]:\.?)$/.test(name) ? '' : name;
}

/** Files in Windows `tree /F` output are indented like the folders next to them, without a connector. */
function parseWindowsFile(line: string): TreeNode | null {
    const { level, rest } = splitIndentation(line);
    return level > 0 && !/^\s/.test(rest)
        ? { name: rest.trim(), level: level - 1, isDirectory: false }
        : null;
}

export interface PlainTextParseResult {
    structure: FolderStructure;
    /** 1-based numbers of the lines that could not be read. */
    invalidLines: number[];
}

export function parsePlainTextToStructure(content: string): PlainTextParseResult {
    const lines = content.split('\n');
    const firstTreeLine = lines.findIndex((line) => LOOKS_LIKE_TREE.test(line));
    // A Windows path above an ordinary tree does not make it Windows output.
    const isOrdinary = lines.some((line) => CONNECTOR.test(splitIndentation(line).rest));
    const windowsRoot = isOrdinary
        ? -1
        : lines
              .slice(0, firstTreeLine < 0 ? undefined : firstTreeLine)
              .findIndex((line) => WINDOWS_ROOT.test(line.trim()));
    const isWindows =
        windowsRoot >= 0 ||
        lines.some((line) => WINDOWS_CONNECTOR.test(splitIndentation(line).rest));

    // Everything above the root line of Windows output is its heading.
    const candidates = lines
        .map((line, index) => ({ line, number: index + 1 }))
        .filter(({ line, number }) => number > windowsRoot + 1 && !DECORATION.test(line));

    type Item = { number: number; node?: TreeNode; root?: string };
    const items = candidates.map(({ line, number }, index): Item => {
        const node = TreeParser.parseLine(line);
        if (node) {
            return { number, node };
        }
        if (LOOKS_LIKE_TREE.test(line)) {
            return { number };
        }
        const next = candidates[index + 1];
        if (next && TreeParser.parseLine(next.line)) {
            const root = rootFolderName(line, index === 0);
            if (root !== undefined) {
                return { number, root };
            }
        }
        return { number, node: (isWindows && parseWindowsFile(line)) || undefined };
    });

    const structure = Object.create(null) as FolderStructure;
    if (!items.some(({ node }) => node) && firstTreeLine < 0) {
        return { structure, invalidLines: [] };
    }

    // In a real Windows listing only folders have connectors, so empty ones are known too.
    const connectorMeansFolder =
        windowsRoot >= 0 ||
        candidates.some(({ line }, index) => items[index].node && !LOOKS_LIKE_TREE.test(line));

    const invalidLines: number[] = [];
    let base = structure;
    /** The open directories, one per level, starting with the one that holds level 0. */
    let stack = [base];
    let indentationOffset: number | undefined;

    const openDirectory = (parent: FolderStructure, name: string): FolderStructure => {
        const existing = Object.prototype.hasOwnProperty.call(parent, name)
            ? parent[name]
            : undefined;
        if (existing !== undefined && isDirectoryNode(existing)) {
            return existing;
        }
        const directory = Object.create(null) as FolderStructure;
        addDirectory(parent, name, directory);
        return directory;
    };

    items.forEach(({ number, node, root }, index) => {
        if (root !== undefined) {
            base = root ? openDirectory(structure, root) : structure;
            stack = [base];
            indentationOffset = undefined;
            return;
        }
        if (!node || (indentationOffset === undefined && node.level > 1)) {
            invalidLines.push(number);
            return;
        }
        indentationOffset ??= node.level;
        const level = node.level - indentationOffset;
        if (level < 0 || level >= stack.length) {
            invalidLines.push(number);
            return;
        }

        stack.length = level + 1;
        const parent = stack[level];
        const isFolder =
            node.isDirectory ||
            // `tree` prints folders without a slash; what is inside them gives them away.
            (items[index + 1]?.node?.level ?? 0) > node.level ||
            (connectorMeansFolder &&
                WINDOWS_CONNECTOR.test(splitIndentation(candidates[index].line).rest));
        if (isFolder) {
            stack.push(openDirectory(parent, node.name));
        } else {
            addFile(parent, node.name);
        }
    });

    return { structure, invalidLines };
}
