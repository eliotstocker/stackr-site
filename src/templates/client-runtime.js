import { renderHighlighterScript } from './highlighter.js';

/**
 * Generates the embedded client-side runtime script for *stac.kr pages:
 * - Click-to-copy helpers (`copyInstallPill`, `copyPromptBox`, `copyCodeCard`)
 * - Accessible tab strip controller (`selectTab`, `initTabs`)
 * - Syntax highlighting engine (`renderHighlighterScript`), configurable via `siteConfig.highlight`
 * - Analogue ASCII logo glitch engine (`initAsciiGlitch`), configurable via `siteConfig.glitch`
 */
export function renderClientRuntime(glitchConfig = {}, highlightConfig = true) {
  const parts = [
    renderInteractiveHelpers(),
    `  (${initTabs.toString()})();`
  ];
  if (highlightConfig !== false) {
    parts.push(renderHighlighterScript());
  }
  if (glitchConfig !== false) {
    parts.push(renderAsciiGlitchScript(glitchConfig));
  }
  return `<script>\n${parts.join('\n')}\n</script>`;
}

function renderAsciiGlitchScript(glitchConfig = {}) {
  const minDelay = glitchConfig.minDelay ?? 6500;
  const maxDelaySpread = (glitchConfig.maxDelay ?? 14000) - minDelay;

  return `  // Analogue ASCII Logo Glitch Engine (localized horizontal shear & char static)
  (function initAsciiGlitch() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const logo = document.querySelector('.ascii-logo');
    if (!logo) return;

    const rawLines = logo.textContent.split('\\n');
    const maxLen = Math.max(...rawLines.map((l) => l.length));
    const baseLines = rawLines.map((l) => l.padEnd(maxLen, ' '));
    const baseText = baseLines.join('\\n');
    logo.textContent = baseText;

    const GLITCH_CHARS = '_|/\\\\[]=-~:;+*#░▒▓';

    function renderCorruptedFrame(intensity = 1) {
      // Pick 1 or 2 localized horizontal windows (8 to 18 columns wide)
      const nextLines = baseLines.map((line) => line.split(''));
      const numPatches = Math.random() < 0.45 ? 2 : 1;

      for (let p = 0; p < numPatches; p++) {
        const sliceWidth = 8 + Math.floor(Math.random() * 12 * intensity);
        const sliceStart = Math.floor(Math.random() * Math.max(1, maxLen - sliceWidth));
        const sliceEnd = Math.min(maxLen, sliceStart + sliceWidth);
        const shearRow = Math.floor(Math.random() * baseLines.length);
        const shearShift = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2));

        baseLines.forEach((line, r) => {
          // Analogue horizontal scanline shear on the chosen row within/around the slice
          if (r === shearRow) {
            for (let c = Math.max(0, sliceStart - 2); c < Math.min(maxLen, sliceEnd + 2); c++) {
              const srcCol = c - shearShift;
              nextLines[r][c] = (srcCol >= 0 && srcCol < maxLen) ? line[srcCol] : ' ';
            }
          }

          // Localized character static corruption inside the slice
          for (let c = sliceStart; c < sliceEnd; c++) {
            const orig = nextLines[r][c];
            const isInk = orig !== ' ';
            const prob = isInk ? 0.55 * intensity : 0.14 * intensity;
            if (Math.random() < prob) {
              nextLines[r][c] = (isInk && Math.random() < 0.22)
                ? ' '
                : GLITCH_CHARS[Math.floor(Math.random() * GLITCH_CHARS.length)];
            }
          }
        });
      }

      logo.textContent = nextLines.map((chars) => chars.join('')).join('\\n');
    }

    function triggerBurst(intensity = 1) {
      const frames = 3 + Math.floor(Math.random() * 4);
      let step = 0;

      function tick() {
        if (step < frames) {
          // Occasional brief clean frame mid-burst like an analogue sync recovery
          if (step > 0 && Math.random() < 0.2) {
            logo.textContent = baseText;
          } else {
            renderCorruptedFrame(intensity);
          }
          step++;
          setTimeout(tick, 45 + Math.random() * 45);
        } else {
          logo.textContent = baseText;
        }
      }
      tick();
    }

    function scheduleLoop() {
      const delay = ${minDelay} + Math.random() * ${maxDelaySpread};
      setTimeout(() => {
        triggerBurst(1);
        if (Math.random() < 0.25) {
          setTimeout(() => triggerBurst(0.7), 180 + Math.random() * 120);
        }
        scheduleLoop();
      }, delay);
    }

    setTimeout(() => triggerBurst(0.85), 900);
    scheduleLoop();
    logo.addEventListener('mouseenter', () => triggerBurst(1.15));
  })();`;
}

function renderInteractiveHelpers() {
  return `  function copyInstallPill(el, text) {
    navigator.clipboard.writeText(text).then(() => {
      if (!el.dataset.orig) el.dataset.orig = el.innerText;
      el.classList.add('copied');
      el.innerText = 'Copied to clipboard';
      setTimeout(() => {
        el.innerText = el.dataset.orig;
        el.classList.remove('copied');
      }, 1400);
    });
  }
  function copyPromptBox(btn) {
    const box = btn.closest('.agent-prompt-box');
    const pre = box ? box.querySelector('.agent-prompt-content') : null;
    if (!pre) return;
    navigator.clipboard.writeText(pre.innerText).then(() => {
      const orig = btn.innerText;
      btn.innerText = 'Copied';
      setTimeout(() => btn.innerText = orig, 1600);
    });
  }
  function copyCodeCard(btn) {
    const card = btn.closest('.code-card');
    const code = card ? card.querySelector('pre code') : null;
    if (!code || !navigator.clipboard) return;
    navigator.clipboard.writeText(code.textContent || '').then(() => {
      if (!btn.dataset.orig) btn.dataset.orig = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => {
        btn.textContent = btn.dataset.orig;
      }, 1500);
    });
  }
  function selectTab(btn, shouldFocus) {
    if (!btn) return;
    const root = btn.closest('.tabs');
    if (!root) return;
    const targetId = btn.getAttribute('aria-controls');
    const alreadySelected = btn.getAttribute('aria-selected') === 'true';

    if (!alreadySelected) {
      root.querySelectorAll(':scope > nav .tabs__item').forEach((item) => {
        const b = item.querySelector('.tabs__btn');
        const active = b === btn;
        item.classList.toggle('active', active);
        if (b) {
          b.setAttribute('aria-selected', active ? 'true' : 'false');
          b.setAttribute('tabindex', active ? '0' : '-1');
          b.toggleAttribute('focusgroupstart', active);
        }
      });
      root.querySelectorAll(':scope > .tabs__panel').forEach((panel) => {
        if (panel.id === targetId) {
          panel.removeAttribute('hidden');
          panel.setAttribute('tabindex', '0');
        } else {
          panel.hidden = 'until-found';
          panel.removeAttribute('tabindex');
        }
      });
    }

    try {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    } catch (e) {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    if (shouldFocus) {
      btn.focus();
    }
  }`;
}

function initTabs() {
  const roots = Array.from(document.querySelectorAll('.tabs'));
  if (roots.length < 1) {
    return;
  }

  roots.forEach((root) => {
    const tablist = root.querySelector(':scope > nav .tabs__list');
    const tabs = Array.from(root.querySelectorAll(':scope > nav [role="tab"]'));
    const panels = Array.from(root.querySelectorAll(':scope > [role="tabpanel"]'));
    if (!tablist || tabs.length < 1 || panels.length < 1) {
      return;
    }

    tablist.addEventListener('focusin', (event) => {
      const tab = event.target.closest('[role="tab"]');
      if (tab) {
        selectTab(tab, false);
      }
    });

    if (!Object.hasOwn(HTMLElement.prototype, 'focusGroup')) {
      tablist.addEventListener('keydown', (event) => {
        const current = event.target.closest('[role="tab"]');
        if (!current) return;
        const idx = tabs.indexOf(current);
        if (idx < 0) return;

        let targetIdx = -1;
        if (event.key === 'ArrowRight') {
          targetIdx = (idx + 1) % tabs.length;
        } else if (event.key === 'ArrowLeft') {
          targetIdx = (idx - 1 + tabs.length) % tabs.length;
        } else if (event.key === 'Home') {
          targetIdx = 0;
        } else if (event.key === 'End') {
          targetIdx = tabs.length - 1;
        }

        if (targetIdx > -1) {
          event.preventDefault();
          selectTab(tabs[targetIdx], true);
        }
      });
    }

    root.addEventListener('beforematch', (event) => {
      const panel = event.target.closest('[role="tabpanel"]');
      if (!panel) return;
      const tab = document.getElementById(panel.getAttribute('aria-labelledby'));
      if (tab) {
        selectTab(tab, false);
      }
    });

    function syncHash(shouldScroll) {
      const hashId = window.location.hash ? window.location.hash.slice(1) : '';
      if (!hashId) return;
      const targetPanel = panels.find((p) => p.id === hashId);
      if (targetPanel) {
        const targetTab = document.getElementById(targetPanel.getAttribute('aria-labelledby'));
        selectTab(targetTab, false);
        if (shouldScroll) {
          root.scrollIntoView({ block: 'start' });
        }
      }
    }
    syncHash(false);
    window.addEventListener('hashchange', syncHash.bind(null, true));

    if (!CSS.supports('animation-timeline', 'scroll()') && 'IntersectionObserver' in window) {
      const firstTab = tabs[0];
      const lastTab = tabs[tabs.length - 1];
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach(({ target, intersectionRatio }) => {
            tablist.classList.toggle(target === firstTab ? 'more-start' : 'more-end', intersectionRatio < 1);
          });
        },
        { root: tablist, threshold: 1, rootMargin: '1px' }
      );
      observer.observe(firstTab);
      observer.observe(lastTab);
    }
  });
}
