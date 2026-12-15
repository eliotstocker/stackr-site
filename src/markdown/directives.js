import { escapeAttr, escapeHtml, slugify } from '../utils/html.js';
import { parseInline } from './inline.js';

/**
 * Pluggable directive registry (`:::directive [arg] ... :::`).
 * Each handler receives `{ type, arg, inner, restoredInner, baseDir, renderBlocks, splitByH3 }`
 * and returns an HTML string.
 */
const DIRECTIVE_HANDLERS = new Map();
let tabGroupCounter = 0;

/**
 * Registers a custom `:::name` directive handler (or overrides a built-in one).
 */
export function registerDirective(name, handler) {
  DIRECTIVE_HANDLERS.set(String(name).toLowerCase(), handler);
}

/**
 * Splits a directive body on `### Subheading` into `{ title, body }` blocks.
 */
export function splitByH3(text) {
  const parts = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^###\s+(.*)$/);
    if (m) {
      if (current) parts.push({ title: current.title, body: current.lines.join('\n').trim() });
      current = { title: m[1].trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) {
    parts.push({ title: current.title, body: current.lines.join('\n').trim() });
  }
  return parts;
}

// Built-in: :::features (3-column typographic grid)
registerDirective('features', ({ inner, baseDir, renderBlocks }) => {
  const cards = splitByH3(inner);
  const cardsHtml = cards
    .map((c) => `<div class="feature">\n<h3>${parseInline(c.title)}</h3>\n${renderBlocks(c.body, baseDir)}\n</div>`)
    .join('\n');
  return `<div class="features">\n${cardsHtml}\n</div>`;
});

// Built-in: :::flow (2-column numbered 01/02/03 steps)
registerDirective('flow', ({ inner, baseDir, renderBlocks }) => {
  const steps = splitByH3(inner);
  const stepsHtml = steps
    .map((s, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      return `<div class="flow-step">
  <div class="step-num">${num}</div>
  <div class="step-content">
    <h3>${parseInline(s.title)}</h3>
    ${renderBlocks(s.body, baseDir)}
  </div>
</div>`;
    })
    .join('\n');
  return `<div class="flow-grid">\n${stepsHtml}\n</div>`;
});

// Built-in: :::tabs (accessible tabbed interface split by ### Tab Title {#optional-id})
registerDirective('tabs', ({ arg, inner, baseDir, renderBlocks }) => {
  const tabs = splitByH3(inner);
  if (tabs.length < 1) return '';
  const groupId = ++tabGroupCounter;
  const navLabel = escapeAttr((arg || '').trim() || 'Tabs');

  const resolvedTabs = tabs.map((tab, idx) => {
    const idMatch = tab.title.match(/^(.*?)\s*\{#([a-zA-Z0-9_-]+)\}\s*$/);
    const rawTitle = idMatch ? idMatch[1].trim() : tab.title;
    const customId = idMatch ? idMatch[2] : '';
    const slug = slugify(rawTitle) || `tab-${idx + 1}`;
    const panelId = customId || `panel-${groupId}-${slug}`;
    const tabId = customId ? `tab-${customId}` : `tab-${groupId}-${slug}`;
    return { ...tab, rawTitle, tabId, panelId };
  });

  const navItemsHtml = resolvedTabs
    .map((tab, idx) => {
      const isActive = idx === 0;
      const focusAttrs = isActive ? ' tabindex="0" focusgroupstart' : ' tabindex="-1"';
      return `      <li class="tabs__item${isActive ? ' active' : ''}" role="presentation">
        <button type="button" class="tabs__btn" role="tab" aria-selected="${isActive ? 'true' : 'false'}" aria-controls="${tab.panelId}" id="${tab.tabId}"${focusAttrs} onclick="selectTab(this)">${parseInline(tab.rawTitle)}</button>
      </li>`;
    })
    .join('\n');

  const panelsHtml = resolvedTabs
    .map((tab, idx) => {
      const stateAttrs = idx === 0 ? ' tabindex="0"' : ' hidden="until-found"';
      return `  <div class="tabs__panel" id="${tab.panelId}" role="tabpanel" aria-labelledby="${tab.tabId}"${stateAttrs}>
${renderBlocks(tab.body, baseDir)}
  </div>`;
    })
    .join('\n');

  return `<div class="tabs">
  <nav aria-label="${navLabel}">
    <ul class="tabs__list" role="tablist" focusgroup="tablist nomemory">
${navItemsHtml}
    </ul>
  </nav>
${panelsHtml}
</div>`;
});

// Built-in: :::columns [N] (multi-column responsive grid, defaults to 2)
registerDirective('columns', ({ arg, inner, baseDir, renderBlocks }) => {
  const parsed = Number.parseInt((arg || '').trim(), 10);
  const cols = Number.isFinite(parsed) && parsed >= 1 && parsed <= 4 ? parsed : 2;
  const styleAttr = cols !== 2 ? ` style="--cols: ${cols}"` : '';
  return `<div class="columns-grid"${styleAttr}>\n${renderBlocks(inner, baseDir)}\n</div>`;
});

// Built-in: :::callout [Title] (accent-bordered contextual note box)
registerDirective('callout', ({ arg, inner, baseDir, renderBlocks }) => {
  const title = (arg || '').trim();
  const titleHtml = title ? `  <div class="callout__title">${parseInline(title)}</div>\n` : '';
  return `<aside class="callout">\n${titleHtml}${renderBlocks(inner, baseDir)}\n</aside>`;
});

// Built-in: :::cli (2-column CLI command list)
registerDirective('cli', ({ inner, baseDir, renderBlocks }) => {
  return renderBlocks(inner, baseDir).replace(/<ul>/, '<ul class="cli-grid">');
});

// Built-in: :::cta (hero CTA row with click-to-copy install pills & buttons)
registerDirective('cta', ({ inner }) => {
  const items = inner
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const codeMatch = line.match(/^[-*]?\s*`([^`]+)`$/);
      if (codeMatch) {
        const cmd = escapeHtml(codeMatch[1]);
        return `<code class="install" role="button" tabindex="0" onclick="copyInstallPill(this, '${cmd.replace(/'/g, "\\'")}')" title="Click to copy">${cmd}</code>`;
      }
      const linkMatch = line.match(/^[-*]?\s*\[([^\]]+)\]\(([^)]+)\)(?:\{([^}]+)\})?$/);
      if (linkMatch) {
        const rawAttrs = linkMatch[3] || '';
        const extraClasses = rawAttrs
          .split(/\s+/)
          .filter((t) => t.startsWith('.'))
          .map((t) => t.slice(1))
          .filter((c) => c && c !== 'btn' && c !== 'btn-primary');
        const isPrimary = rawAttrs.includes('primary');
        const cls = ['btn', ...(isPrimary ? ['btn-primary'] : []), ...extraClasses].join(' ');
        return `<a class="${cls}" href="${linkMatch[2]}">${parseInline(linkMatch[1])}</a>`;
      }
      return parseInline(line);
    });
  return `<div class="cta-row">\n${items.join('\n')}\n</div>`;
});

// Built-in: :::prompt (copyable AI agent prompt box)
registerDirective('prompt', ({ arg, restoredInner }) => {
  const cleanArg = (arg || '').replace(/^[^\w\s]+\s*/, '').trim();
  const title = cleanArg || 'Prompt for Claude, Cursor, Copilot & Gemini';
  const rawPrompt = restoredInner.replace(/^```[a-zA-Z0-9_-]*\r?\n|\r?\n```$/g, '').trim();
  return `<div class="agent-prompt-box">
  <div class="agent-prompt-header">
    <span class="agent-prompt-title">${escapeHtml(title)}</span>
    <button type="button" class="copy-text-btn" onclick="copyPromptBox(this)">Copy</button>
  </div>
  <pre class="agent-prompt-content">${escapeHtml(rawPrompt)}</pre>
</div>`;
});

/**
 * Dispatches a `:::directive` block to its registered handler, or falls back to `<div class="{type}">`.
 */
export function renderDirective(type, arg, inner, codeBlocks, baseDir, renderBlocks) {
  const restoredInner = inner.replace(/\x00BLOCKCODE(\d+)\x00/g, (_, idx) => codeBlocks[Number(idx)]);
  const handler = DIRECTIVE_HANDLERS.get(String(type).toLowerCase());
  if (handler) {
    return handler({
      type,
      arg,
      inner,
      restoredInner,
      baseDir,
      renderBlocks,
      splitByH3,
      parseInline,
      escapeHtml
    });
  }
  return `<div class="${escapeHtml(type)}">\n${renderBlocks(inner, baseDir)}\n</div>`;
}
