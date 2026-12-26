import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { announceCliOnce, CLI_ANNOUNCEMENT, CLI_ANNOUNCEMENT_KEY } from '../src/whatsNew';
import { activate } from '../src/extension';
import { CHANGELOG_URL } from '../src/constants';
import { mockOpenExternal, resetVscodeMocks } from './__mocks__/vscode';

/** An extension context with an in-memory global state, like VS Code's. */
function createContext(initial: Record<string, unknown> = {}) {
    const store = new Map(Object.entries(initial));
    const order: string[] = [];
    const globalState = {
        setKeysForSync: vi.fn((keys: readonly string[]) => order.push(`sync:${keys.join(',')}`)),
        get: vi.fn(<T>(key: string) => {
            order.push(`get:${key}`);
            return store.get(key) as T | undefined;
        }),
        update: vi.fn(async (key: string, value: unknown) => {
            order.push(`update:${key}`);
            store.set(key, value);
        }),
    };
    const context = {
        subscriptions: [],
        globalState,
        extensionUri: vscode.Uri.file('/ext'),
    } as unknown as vscode.ExtensionContext;
    return { context, store, order, globalState };
}

describe('CLI announcement', () => {
    beforeEach(() => {
        resetVscodeMocks();
    });

    it('shows once, with the two actions', async () => {
        const { context, store } = createContext();
        vscode.window.showInformationMessage.mockResolvedValueOnce(undefined);

        await announceCliOnce(context);
        await announceCliOnce(context);

        expect(vscode.window.showInformationMessage).toHaveBeenCalledOnce();
        expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
            CLI_ANNOUNCEMENT,
            "What's New",
            'Copy command',
        );
        expect(store.get(CLI_ANNOUNCEMENT_KEY)).toBe(true);
    });

    it('syncs the flag, registering it before reading it, and saves it before showing', async () => {
        const { context, order } = createContext();
        vscode.window.showInformationMessage.mockImplementationOnce(async () => {
            order.push('shown');
            return undefined;
        });
        await announceCliOnce(context);

        expect(order[0]).toBe(`sync:${CLI_ANNOUNCEMENT_KEY}`);
        expect(order.indexOf(`update:${CLI_ANNOUNCEMENT_KEY}`)).toBeLessThan(
            order.indexOf('shown'),
        );
    });

    it('stays quiet when already shown, for example on another synced machine', async () => {
        const { context } = createContext({ [CLI_ANNOUNCEMENT_KEY]: true });
        await announceCliOnce(context);
        expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    });

    it('copies the command from the notification', async () => {
        const { context } = createContext();
        vscode.window.showInformationMessage.mockResolvedValueOnce('Copy command');
        await announceCliOnce(context);
        expect(vscode.env.clipboard.writeText).toHaveBeenCalledWith('npx folder-structure-pro');
        expect(vscode.window.showInformationMessage).toHaveBeenLastCalledWith(
            'Copied "npx folder-structure-pro". Paste it in any terminal.',
        );
    });

    it('reports a failed copy', async () => {
        const { context } = createContext();
        vscode.window.showInformationMessage.mockResolvedValueOnce('Copy command');
        vi.mocked(vscode.env.clipboard.writeText).mockRejectedValueOnce(new Error('denied'));
        await announceCliOnce(context);
        expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('Failed to copy the command');
    });

    it('opens the changelog from the notification', async () => {
        const { context } = createContext();
        vscode.window.showInformationMessage.mockResolvedValueOnce("What's New");
        await announceCliOnce(context);
        expect(mockOpenExternal).toHaveBeenCalledExactlyOnceWith(vscode.Uri.parse(CHANGELOG_URL));
        expect(vscode.window.createWebviewPanel).not.toHaveBeenCalled();
    });

    it('never lets the announcement break activation', async () => {
        const { context, globalState } = createContext();
        globalState.update.mockRejectedValue(new Error('storage unavailable'));
        expect(() => activate(context)).not.toThrow();
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
});
