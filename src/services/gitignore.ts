import * as vscode from 'vscode';

export class GitignoreService {
    static getTraversalOptions(): {
        ignorePatterns: string[];
        respectGitignore: boolean;
        includeHidden: boolean;
    } {
        const config = vscode.workspace.getConfiguration('folderStructure');
        const ignorePatterns = config.get<string[]>('ignorePatterns', ['node_modules', '.*']);
        const respectGitignore = config.get<boolean>('respectGitignore', true);

        return {
            // Someone who removes `.*` wants to see .github, not the thousands of files in .git.
            ignorePatterns: [...ignorePatterns, '.git'],
            respectGitignore,
            // The default `.*` pattern hides these, so that users can change it.
            includeHidden: true,
        };
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
