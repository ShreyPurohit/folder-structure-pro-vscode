export const getExample = (formatChoice: string): string => {
    return formatChoice === 'Plain Text Format'
        ? `Directory structure:
└── project/
    ├── src/
    │   ├── index.js
    │   └── styles.css
    └── README.md`
        : `{
  "project": {
    "src": {
      "index": "js",
      "styles": "css"
    },
    "README": "md"
  }
}`;
};

/** Small stroke icons, drawn inline so the webview needs no extra files. */
export const ICONS = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    terminal: '<path d="M4 17l6-5-6-5M12 19h8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    external:
        '<path d="M14 3h7v7M10 14L21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
};

export const icon = (name: keyof typeof ICONS): string =>
    `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

/**
 * Every colour comes from the user's VS Code theme. Some are missing in some themes: only
 * high-contrast themes define the contrast borders, and they leave out many backgrounds. Those
 * have a fallback here. `color-mix()` is not an option, because VS Code 1.74 cannot read it.
 */
export const getStyles = (): string => `
:root {
    --text: var(--vscode-foreground);
    --muted: var(--vscode-descriptionForeground);
    --line: var(--vscode-contrastBorder, var(--vscode-panel-border, rgba(128,128,128,.35)));
    --control-line: var(--vscode-contrastBorder, var(--vscode-input-border, rgba(128,128,128,.35)));
    --button-line: var(--vscode-contrastBorder, var(--vscode-button-border, transparent));
    --good: var(--vscode-gitDecoration-addedResourceForeground, var(--vscode-foreground));
    --bad: var(--vscode-errorForeground);
    --mono: var(--vscode-editor-font-family, monospace);
    --code-size: var(--vscode-editor-font-size, 13px);
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
body {
    margin: 0;
    padding: 16px 20px;
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size, 13px);
    line-height: 1.5;
    color: var(--text);
    background: var(--vscode-editor-background);
}
button { font: inherit; }
:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
.container { max-width: 1100px; margin: 0 auto; }
.icon { width: 16px; height: 16px; flex: none; stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.mono { font-family: var(--mono); }

header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 16px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
.title { margin: 0; font-size: 1.4em; font-weight: 600; }
.subtitle { margin: 2px 0 0; color: var(--muted); }
.header-actions { display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%; }
.header-actions .btn { flex: none; }
.destination { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.destination-label { white-space: nowrap; color: var(--muted); }
.destination-path { max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }

.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 30px; padding: 4px 12px; border: 1px solid var(--button-line); border-radius: 2px; background: var(--vscode-button-secondaryBackground, transparent); color: var(--vscode-button-secondaryForeground, var(--text)); cursor: pointer; white-space: nowrap; }
.btn:hover { background: var(--vscode-button-secondaryHoverBackground, transparent); }
.btn-sm { min-height: 26px; padding: 2px 10px; }
.btn-ghost { background: transparent; color: var(--text); }
.btn-ghost:hover { background: var(--vscode-toolbar-hoverBackground, transparent); }
.btn-primary { background: var(--vscode-button-background, transparent); color: var(--vscode-button-foreground); }
.btn-primary:hover { background: var(--vscode-button-hoverBackground, var(--vscode-button-background, transparent)); }
.btn:not(:disabled):hover { outline: 1px dashed var(--vscode-contrastActiveBorder, transparent); outline-offset: 1px; }
.btn:not(:disabled):focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
.btn:disabled { opacity: .5; cursor: default; }

.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 12px 0; }
.segmented { display: inline-flex; border: 1px solid var(--control-line); border-radius: 2px; }
.segmented label { position: relative; cursor: pointer; }
.segmented input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.segmented span { display: block; padding: 2px 12px; }
.segmented input:checked + span { background: var(--vscode-button-background, transparent); color: var(--vscode-button-foreground); outline: 2px solid var(--vscode-contrastActiveBorder, transparent); outline-offset: -3px; }
.segmented input:focus-visible + span { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
.tip { margin-left: auto; color: var(--muted); }

.content { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 16px; }
.pane { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.pane-label { min-height: 24px; display: flex; align-items: center; gap: 8px; font-weight: 600; }
.code-box, .editor { border: 1px solid var(--control-line); border-radius: 2px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); font-family: var(--mono); font-size: var(--code-size); }
.code-box, .editor textarea { width: 100%; height: clamp(180px,48vh,420px); margin: 0; line-height: 1.6; overflow: auto; }
.code-box { padding: 10px 12px; }
.editor { --digits: 1; position: relative; overflow: hidden; }
.editor:focus-within { border-color: var(--vscode-focusBorder); }
.editor textarea { display: block; padding: 10px 12px 10px calc(var(--digits)*1ch + 30px); border: 0; outline: none; background: transparent; color: inherit; font: inherit; line-height: 1.6; resize: vertical; white-space: pre; overflow-wrap: normal; }
.editor textarea::placeholder { color: var(--vscode-input-placeholderForeground); }
.line-numbers { position: absolute; top: 0; bottom: 0; left: 0; width: calc(var(--digits)*1ch + 18px); padding: 10px 8px 40px 10px; border-right: 1px solid var(--line); color: var(--vscode-editorLineNumber-foreground); line-height: 1.6; text-align: right; white-space: pre; overflow: hidden; user-select: none; }
.output { white-space: pre; }
.output.placeholder { color: var(--muted); white-space: normal; overflow-wrap: anywhere; font-family: inherit; font-size: inherit; }
.output.placeholder.error { color: var(--text); }
.problems { list-style: none; display: flex; flex-direction: column; gap: 6px; font-family: inherit; font-size: inherit; }
.problems li { display: flex; flex-wrap: wrap; gap: 4px 10px; padding: 4px 10px; border: 1px solid var(--vscode-inputValidation-errorBorder, var(--bad)); border-radius: 2px; background: var(--vscode-inputValidation-errorBackground, transparent); color: var(--vscode-inputValidation-errorForeground, var(--text)); }
.problems .line-no { font-weight: 600; }
.problems .line-text { font-family: var(--mono); overflow-wrap: anywhere; }
.badge { padding: 0 8px; border: 1px solid; border-radius: 10px; font-size: .9em; font-weight: 400; color: var(--muted); }
.badge.valid { color: var(--good); }
.badge.invalid { color: var(--text); border-color: var(--bad); }

footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; padding: 14px 0; }
.summary { display: flex; align-items: flex-start; gap: 8px; min-width: 0; flex: 1 1 320px; color: var(--muted); }
.summary b { color: var(--text); }
#summaryText { min-width: 0; overflow-wrap: anywhere; }
.dot { width: 8px; height: 8px; margin-top: 6px; border-radius: 50%; flex: none; background: var(--muted); }
.summary.valid .dot { background: var(--good); }
.summary.invalid .dot { background: var(--bad); }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }

.cli-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 0; border-top: 1px solid var(--line); }
.cli-text { flex: 1 1 260px; min-width: 0; color: var(--muted); }
.cli-text b { color: var(--text); }
.cli-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
.cli-command { display: inline-flex; align-items: center; gap: 10px; min-width: 0; max-width: 100%; }
.cli-command code { min-width: 0; font-family: var(--mono); font-size: var(--code-size); color: var(--text); background: transparent; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cli-command .prompt { margin-right: 6px; color: var(--muted); user-select: none; }

@media (max-width:900px) {
    .tip { display: none; }
    .destination-path { max-width: 200px; }
}
@media (max-width:720px) {
    body { padding: 10px; }
    .content { grid-template-columns: minmax(0,1fr); }
    .code-box, .editor textarea { height: clamp(150px,32vh,300px); }
    .header-actions { width: 100%; }
    .destination { flex: 1 1 auto; }
    .destination-path { max-width: none; }
}
@media (max-width:480px) {
    .subtitle, .destination-label { display: none; }
    .actions, .cli-actions, .cli-command { width: 100%; }
    .actions .btn { flex: 1 1 auto; }
    .cli-command { justify-content: space-between; }
}
`;

/**
 * The webview script. Plain JavaScript with no template literals, so nothing here needs
 * escaping; values from the extension are inserted with JSON.stringify. The format comes from a
 * setting that a repository can fill with anything, so "<" is escaped too: otherwise a value
 * containing "</script>" would end this script and start its own.
 */
export const getScripts = (formatChoice: string): string => {
    const examples = JSON.stringify({
        'Plain Text Format': getExample('Plain Text Format'),
        'JSON Format': getExample('JSON Format'),
    });
    return `<script>(function(){
var vscode = acquireVsCodeApi();
var examples = ${examples};
var format = ${JSON.stringify(formatChoice).replace(/</g, '\\u003c')};
var destinationName = '';
var $ = function(id){ return document.getElementById(id); };
var textarea = $('folderStructure'), preview = $('preview'), problems = $('problems'),
    status = $('status'), summary = $('summary'), summaryText = $('summaryText'),
    submitBtn = $('submitBtn'), submitLabel = $('submitLabel'), copyBtn = $('copyBtn'),
    clearBtn = $('clearBtn'), exampleBtn = $('exampleBtn'),
    destinationPath = $('destinationPath'), changeBtn = $('changeDestinationBtn'),
    copyCommandBtn = $('copyCommandBtn'), learnMoreBtn = $('learnMoreBtn'),
    formatInputs = document.querySelectorAll('input[name="format"]');
var lastTree = '', creating = false;
var lineNumbers = $('lineNumbers'), editor = lineNumbers.parentNode, lineCount = 0;

function updateLineNumbers(){
    var count = textarea.value.split('\\n').length;
    if (count !== lineCount) {
        lineCount = count;
        var numbers = [];
        for (var n = 1; n <= count; n++) { numbers.push(n); }
        lineNumbers.textContent = numbers.join('\\n');
        editor.style.setProperty('--digits', String(String(count).length));
    }
    lineNumbers.scrollTop = textarea.scrollTop;
}

function plural(count, one, many){ return count + ' ' + (count === 1 ? one : many); }
function setText(node, text){ if (node) { node.textContent = text; } }

function setCanSubmit(canSubmit, items){
    if (creating) { submitBtn.disabled = true; setText(submitLabel, 'Creating…'); return; }
    submitBtn.disabled = !canSubmit;
    submitBtn.title = canSubmit ? 'Create this structure (Ctrl+Enter)' : 'Enter a valid structure first';
    setText(submitLabel, canSubmit && items ? 'Create ' + plural(items, 'item', 'items') : 'Create');
}
function setBadge(kind, text){ status.className = 'badge' + (kind ? ' ' + kind : ''); setText(status, text); }
function setSummary(kind, html){ summary.className = 'summary' + (kind ? ' ' + kind : ''); summaryText.innerHTML = html; }
function escapeHtml(value){ return String(value).replace(/[&<>"']/g, function(c){ return '&#' + c.charCodeAt(0) + ';'; }); }
function showPlaceholder(text){
    copyBtn.disabled = true;
    problems.hidden = true; preview.hidden = false;
    preview.className = 'code-box output placeholder'; setText(preview, text); lastTree = '';
}
function showTree(tree){
    copyBtn.disabled = false;
    problems.hidden = true; preview.hidden = false;
    preview.className = 'code-box output'; setText(preview, tree); lastTree = tree;
}
function showProblems(list){
    copyBtn.disabled = true;
    preview.hidden = true; problems.hidden = false; lastTree = '';
    while (problems.firstChild) { problems.removeChild(problems.firstChild); }
    list.forEach(function(problem){
        var item = document.createElement('li');
        var no = document.createElement('span'); no.className = 'line-no'; no.textContent = 'Line ' + problem.line;
        var text = document.createElement('span'); text.className = 'line-text'; text.textContent = problem.text.trim() || '(empty line)';
        item.appendChild(no); item.appendChild(text); problems.appendChild(item);
    });
}
function showEmpty(){
    setCanSubmit(false);
    setBadge('', 'Empty');
    showPlaceholder('The folders and files you paste will appear here.');
    setSummary('', 'Paste a structure, or insert the example to see how it works.');
}

function requestValidation(){
    updateLineNumbers();
    var content = textarea.value;
    if (!content.trim()) { showEmpty(); vscode.postMessage({ command: 'validate', text: '', format: format }); return; }
    setCanSubmit(false);
    setBadge('checking', 'Checking…');
    setSummary('checking', 'Checking your structure…');
    vscode.postMessage({ command: 'validate', text: content, format: format });
}
var timer;
function scheduleValidation(){ updateLineNumbers(); setCanSubmit(false); clearTimeout(timer); timer = setTimeout(requestValidation, 300); }

function onValidation(message){
    if (!textarea.value.trim()) { showEmpty(); return; }
    if (message.valid) {
        var counts = message.counts || { folders: 0, files: 0 };
        var items = counts.folders + counts.files;
        setCanSubmit(true, items);
        setBadge('valid', 'Valid');
        showTree(message.preview || '');
        setSummary('valid', '<span><b>' + escapeHtml(plural(counts.folders, 'folder', 'folders') + ' and ' + plural(counts.files, 'file', 'files')) +
            '</b> will be created in <b class="mono">' + escapeHtml(destinationName) + '</b>. Existing folders are reused, and nothing is replaced without asking.</span>');
        return;
    }
    setCanSubmit(false);
    var list = message.problems || [];
    if (list.length > 0) {
        setBadge('invalid', plural(list.length, 'line', 'lines') + ' to fix');
        showProblems(list);
        setSummary('invalid', 'Fix the ' + (list.length === 1 ? 'line' : 'lines') + ' listed above to continue. Each line needs a tree connector (├── or └──) and an indent of one level at a time.');
    } else {
        setBadge('invalid', 'Invalid');
        showPlaceholder(message.errorMessage || 'This structure cannot be read.');
        preview.className += ' error';
        setSummary('invalid', escapeHtml(message.errorMessage || 'This structure cannot be read.'));
    }
}

function flash(button, text){
    var label = button.querySelector('.label');
    if (!label) { return; }
    var original = label.textContent;
    label.textContent = text; button.classList.add('done');
    setTimeout(function(){ label.textContent = original; button.classList.remove('done'); }, 1500);
}
function setFormat(next){
    format = next;
    textarea.placeholder = next === 'JSON Format'
        ? 'Paste JSON here…'
        : 'Paste a folder tree here…';
    requestValidation();
}

textarea.addEventListener('input', scheduleValidation);
textarea.addEventListener('scroll', function(){ lineNumbers.scrollTop = textarea.scrollTop; });
textarea.addEventListener('keydown', function(event){
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !submitBtn.disabled) { submitBtn.click(); }
});
submitBtn.addEventListener('click', function(){
    if (submitBtn.disabled || !textarea.value.trim()) { return; }
    creating = true; setCanSubmit(false);
    vscode.postMessage({ command: 'submit', text: textarea.value, format: format });
});
copyBtn.addEventListener('click', function(){
    if (!lastTree) { return; }
    vscode.postMessage({ command: 'copyPreview', text: lastTree });
    flash(copyBtn, 'Copied');
});
clearBtn.addEventListener('click', function(){ textarea.value = ''; requestValidation(); textarea.focus(); });
exampleBtn.addEventListener('click', function(){ textarea.value = examples[format]; requestValidation(); textarea.focus(); });
changeBtn.addEventListener('click', function(){ vscode.postMessage({ command: 'changeDestination' }); });
copyCommandBtn.addEventListener('click', function(){ vscode.postMessage({ command: 'copyCommand' }); flash(copyCommandBtn, 'Copied'); });
learnMoreBtn.addEventListener('click', function(){ vscode.postMessage({ command: 'learnMore' }); });
for (var i = 0; i < formatInputs.length; i++) {
    formatInputs[i].addEventListener('change', function(){ setFormat(this.value); });
}

window.addEventListener('message', function(event){
    var message = event.data || {};
    if (message.command === 'validationResult') { onValidation(message); }
    if (message.command === 'submitFinished') { creating = false; requestValidation(); }
    if (message.command === 'destination') {
        destinationName = message.name || '';
        setText($('destinationPathText') || destinationPath, message.path || '');
        if (destinationPath) { destinationPath.title = message.path || ''; }
        requestValidation();
    }
});

destinationName = destinationPath ? destinationPath.getAttribute('data-name') || '' : '';
setFormat(format);
setTimeout(function(){ textarea.focus(); }, 100);
})();</script>`;
};

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
