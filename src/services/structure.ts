import * as vscode from 'vscode';
import {
    executeStructureCreation,
    formatJson,
    formatPlainText,
    parseStructureInput,
    planStructureCreation,
    traverseFolderStructure,
    type CreationAbortSignal,
    type CreationConflictResolution,
    type StructureCreationPlan,
    type StructureCreationResult,
    type StructureInputResult,
} from '@folder-structure-pro/core';
import { FolderStructure, OutputFormat } from '../types';
import { GitignoreService } from './gitignore';
import { VSCodeFileSystemAdapter } from '../adapters/vscodeFileSystem';

export class StructureService {
    static async getStructure(dirUri: vscode.Uri): Promise<FolderStructure> {
        const fileSystem = new VSCodeFileSystemAdapter();
        const workspaceFolder = vscode.workspace.getWorkspaceFolder(dirUri);
        return traverseFolderStructure(fileSystem, fileSystem.toFolderPath(dirUri), {
            ...GitignoreService.getTraversalOptions(),
            workspaceRoot: workspaceFolder && fileSystem.toFolderPath(workspaceFolder.uri),
        });
    }

    static formatStructure(structure: FolderStructure, format: OutputFormat): string {
        return format === 'Plain Text Format' ? formatPlainText(structure) : formatJson(structure);
    }

    static formatAsTree(structure: FolderStructure): string {
        return formatPlainText(structure);
    }

    /**
     * Reads a structure the user typed or pasted, with the shared core rules. `format`
     * is the one chosen in the webview.
     */
    static readStructure(text: string, format: OutputFormat): StructureInputResult {
        return parseStructureInput(text, {
            format: format === 'JSON Format' ? 'json' : 'text',
        });
    }

    /** Checks the structure against the destination: safe names, and what already exists. */
    static async planCreation(
        destination: vscode.Uri,
        structure: FolderStructure,
    ): Promise<StructureCreationPlan> {
        const fileSystem = new VSCodeFileSystemAdapter();
        return planStructureCreation(fileSystem, fileSystem.toFolderPath(destination), structure);
    }

    static async hasTrash(folder: vscode.Uri): Promise<boolean> {
        const fileSystem = new VSCodeFileSystemAdapter();
        return fileSystem.hasTrash(fileSystem.toFolderPath(folder));
    }

    /**
     * Creates the planned structure, all or nothing. Without `useTrash`, the old versions of
     * replaced files are deleted for good.
     */
    static async executeCreation(
        plan: StructureCreationPlan,
        conflictResolution: CreationConflictResolution,
        signal?: CreationAbortSignal,
        useTrash = true,
    ): Promise<StructureCreationResult> {
        const fileSystem = new VSCodeFileSystemAdapter({ useTrash });
        return executeStructureCreation(fileSystem, plan, conflictResolution, { signal });
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
