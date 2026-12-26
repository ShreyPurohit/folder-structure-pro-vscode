import * as vscode from 'vscode';
import { CHANGELOG_URL, CLI_COMMAND } from './constants';

/** Set once the CLI announcement has been shown, on any machine (synced). */
export const CLI_ANNOUNCEMENT_KEY = 'whatsNew.cliAnnouncementShown';
export const CLI_ANNOUNCEMENT =
    'New: Folder Structure Pro also works from your terminal. Run "npx folder-structure-pro" to copy or create structures from any folder, even over SSH.';

async function copyCommand(): Promise<void> {
    try {
        await vscode.env.clipboard.writeText(CLI_COMMAND);
        vscode.window.showInformationMessage(`Copied "${CLI_COMMAND}". Paste it in any terminal.`);
    } catch {
        vscode.window.showErrorMessage('Failed to copy the command');
    }
}

/**
 * Shows the CLI announcement once, ever. The flag is synced, so Settings Sync users see it
 * on one machine only, and it is saved before the message appears, so windows opening at the
 * same time don't both show it.
 */
export async function announceCliOnce(context: vscode.ExtensionContext): Promise<void> {
    // Register before reading, so a value synced from another machine is respected.
    context.globalState.setKeysForSync([CLI_ANNOUNCEMENT_KEY]);
    if (context.globalState.get<boolean>(CLI_ANNOUNCEMENT_KEY)) {
        return;
    }
    await context.globalState.update(CLI_ANNOUNCEMENT_KEY, true);

    const choice = await vscode.window.showInformationMessage(
        CLI_ANNOUNCEMENT,
        "What's New",
        'Copy command',
    );
    if (choice === "What's New") {
        await showWhatsNew();
    } else if (choice === 'Copy command') {
        await copyCommand();
    }
}

/** Opens the changelog. Also available as the "What's New" command. */
export async function showWhatsNew(): Promise<void> {
    await vscode.env.openExternal(vscode.Uri.parse(CHANGELOG_URL));
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
