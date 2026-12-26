export type FileLeaf = string | string[] | null;

export interface FolderStructure {
    [key: string]: FolderStructure | FileLeaf;
}

export interface TreeNode {
    name: string;
    level: number;
    isDirectory: boolean;
}

function extensionOf(name: string): string {
    const baseName = name.slice(name.lastIndexOf('/') + 1);
    if (baseName === '.' || baseName === '..') {
        return '';
    }
    const dot = baseName.lastIndexOf('.');
    const extension = dot <= 0 ? '' : baseName.slice(dot);
    // "file" and an empty extension are how a structure says "no extension", so a name that
    // really ends like that is kept whole. Splitting it would lose the ending.
    return /^\.(?:file|\s*)$/.test(extension) ? '' : extension;
}

export function fileTypeFor(name: string): string {
    return extensionOf(name).replace(/^\./, '') || 'file';
}

export function baseNameFor(name: string): string {
    const extension = extensionOf(name);
    return extension ? name.slice(0, -extension.length) : name;
}

export function isDirectoryNode(value: FolderStructure[string]): value is FolderStructure {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isFileLeaf(value: FolderStructure[string]): value is FileLeaf {
    return typeof value === 'string' || Array.isArray(value) || value === null;
}

export function mergeFileExtension(existing: FileLeaf | undefined, extension: string): FileLeaf {
    if (existing === undefined) {
        return extension;
    }
    if (existing === null) {
        return extension === 'file' ? null : ['file', extension];
    }
    if (Array.isArray(existing)) {
        return existing.includes(extension) ? existing : [...existing, extension];
    }
    return existing === extension ? existing : [existing, extension];
}

export function fileLeafToDisplayNames(baseName: string, leaf: FileLeaf): string[] {
    const types = Array.isArray(leaf) ? leaf : [leaf];
    return types.map((type) =>
        type === null || type === 'file' || type.trim() === '' ? baseName : `${baseName}.${type}`,
    );
}

export function fileLeafToFileNames(baseName: string, leaf: FileLeaf): string[] {
    return fileLeafToDisplayNames(baseName, leaf);
}

export function normalizeFileLeafExtensions(leaf: FileLeaf): string[] {
    const values = Array.isArray(leaf) ? leaf : [leaf];
    return values.map((value) =>
        value === null || value === 'file' || value.trim() === '' ? 'file' : value,
    );
}

function hasOwnEntry(structure: FolderStructure, name: string): boolean {
    return Object.prototype.hasOwnProperty.call(structure, name);
}

function setEntry(structure: FolderStructure, name: string, value: FolderStructure[string]): void {
    if (name === '__proto__') {
        // Assignment would invoke the inherited __proto__ setter instead of creating an entry.
        Object.defineProperty(structure, name, {
            configurable: true,
            enumerable: true,
            value,
            writable: true,
        });
        return;
    }

    structure[name] = value;
}

/** Adds a file, next to any file with the same base name or folder with the same name. */
export function addFile(structure: FolderStructure, name: string): void {
    const extension = fileTypeFor(name);
    const baseName = baseNameFor(name);
    const existing = hasOwnEntry(structure, baseName) ? structure[baseName] : undefined;
    if (existing !== undefined && isDirectoryNode(existing)) {
        setEntry(structure, name, null);
        return;
    }

    setEntry(
        structure,
        baseName,
        mergeFileExtension(
            existing !== undefined && isFileLeaf(existing) ? existing : undefined,
            extension,
        ),
    );
}

/** Adds a directory. Files stored under the same base name are kept, by their full names. */
export function addDirectory(
    structure: FolderStructure,
    name: string,
    contents: FolderStructure,
): void {
    const previousValue = hasOwnEntry(structure, name) ? structure[name] : undefined;
    if (previousValue !== undefined && isFileLeaf(previousValue)) {
        delete structure[name];
        for (const fileName of fileLeafToFileNames(name, previousValue)) {
            setEntry(structure, fileName, null);
        }
    }
    setEntry(structure, name, contents);
}

/** How many folders and files a structure describes. */
export function countEntries(structure: FolderStructure): { folders: number; files: number } {
    let folders = 0;
    let files = 0;
    const visit = (node: FolderStructure): void => {
        for (const [name, value] of Object.entries(node)) {
            if (isDirectoryNode(value)) {
                folders++;
                visit(value);
            } else if (isFileLeaf(value)) {
                files += fileLeafToFileNames(name, value).length;
            }
        }
    };
    visit(structure);
    return { folders, files };
}
