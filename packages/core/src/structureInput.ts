import type { FolderStructure } from './folderStructure.js';
import { parseJsonWithComments, validateJsonStructure } from './json.js';
import { parsePlainTextToStructure } from './parser.js';

/**
 * Reads a folder structure that someone typed, pasted or saved. It is meant for input of
 * unknown origin: it fixes line endings, guesses the format, and reports problems with line
 * numbers and the offending text.
 */
export type StructureFormat = 'text' | 'json';

export interface InvalidStructureLine {
    /** 1-based line number in the text as the user wrote it. */
    line: number;
    text: string;
}

export type StructureInputResult =
    | { ok: true; format: StructureFormat; structure: FolderStructure }
    | {
          ok: false;
          format: StructureFormat;
          message: string;
          invalidLines: InvalidStructureLine[];
      };

export interface ParseStructureInputOptions {
    /** 'auto' (the default) picks JSON when the text, after any comments, starts with "{". */
    format?: StructureFormat | 'auto';
}

export const EMPTY_STRUCTURE_MESSAGE = 'Empty input or no valid lines.';
export const INVALID_JSON_SHAPE_MESSAGE =
    'JSON structure must be nested objects with string or string[] file types.';

export function detectStructureFormat(text: string): StructureFormat {
    return text
        .replace(/^\uFEFF/, '')
        .replace(/^(?:\s*(?:#|\/\/).*(?:\r\n?|\n|$))*/, '')
        .trimStart()
        .startsWith('{')
        ? 'json'
        : 'text';
}

export function parseStructureInput(
    text: string,
    options: ParseStructureInputOptions = {},
): StructureInputResult {
    const requested = options.format ?? 'auto';
    const format = requested === 'auto' ? detectStructureFormat(text) : requested;

    if (format === 'json') {
        let value: unknown;
        try {
            value = parseJsonWithComments(text.replace(/^\uFEFF/, ''));
        } catch (error) {
            return {
                ok: false,
                format,
                message: `Invalid JSON: ${(error as Error).message}`,
                invalidLines: [],
            };
        }
        return validateJsonStructure(value) && Object.keys(value).length > 0
            ? { ok: true, format, structure: value }
            : {
                  ok: false,
                  format,
                  message: validateJsonStructure(value)
                      ? EMPTY_STRUCTURE_MESSAGE
                      : INVALID_JSON_SHAPE_MESSAGE,
                  invalidLines: [],
              };
    }

    const unified = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const { structure, invalidLines } = parsePlainTextToStructure(unified);
    if (invalidLines.length > 0) {
        const lines = unified.split('\n');
        return {
            ok: false,
            format,
            message: 'Some lines could not be read.',
            invalidLines: invalidLines.map((line) => ({
                line,
                text: lines[line - 1],
            })),
        };
    }
    if (Object.keys(structure).length === 0) {
        return { ok: false, format, message: EMPTY_STRUCTURE_MESSAGE, invalidLines: [] };
    }
    return { ok: true, format, structure };
}
