function initSyntaxHighlights() {
    const codeBlocks = Array.from(document.querySelectorAll('pre code[class*="language-"]'));
    if(codeBlocks.length < 1) {
        return;
    }

    const TOKEN_TYPES = [
        'hl-comment',
        'hl-key',
        'hl-string',
        'hl-number',
        'hl-tag',
        'hl-template',
        'hl-punct',
    ];

    function addToken(tokens, type, start, end, priority) {
        if(end > start) {
            tokens.push({type, start, end, priority: priority || 0});
        }
    }

    function scanTemplates(tokens, text, baseOffset) {
        const re = /\{\{[\s\S]*?\}\}/g;
        let m;
        while((m = re.exec(text)) !== null) {
            addToken(tokens, 'hl-template', baseOffset + m.index, baseOffset + m.index + m[0].length, 1);
        }
    }

    function findInlineComment(str) {
        let quote = '';
        for(let i = 0; i < str.length; i++) {
            const ch = str[i];
            if(quote) {
                if(ch === '\\') {
                    i++;
                    continue;
                }
                if(ch === quote) {
                    quote = '';
                }
                continue;
            }
            if(ch === '"' || ch === '\'') {
                quote = ch;
                continue;
            }
            if(ch === '#' && (i === 0 || /\s/.test(str[i - 1]))) {
                return i;
            }
        }
        return -1;
    }

    function classifyYamlValue(tokens, rawVal, baseOffset) {
        const leading = rawVal.search(/\S/);
        if(leading < 0) {
            return;
        }
        const trimmedEnd = rawVal.replace(/\s+$/, '');
        const start = baseOffset + leading;
        const end = baseOffset + trimmedEnd.length;
        const val = trimmedEnd.slice(leading);

        if(val === '|' || val === '>' || val === '[]' || val === '{}') {
            addToken(tokens, 'hl-punct', start, end, 0);
            return;
        }
        if((val.startsWith('"') && val.endsWith('"')) || (val.startsWith('\'') && val.endsWith('\''))) {
            addToken(tokens, 'hl-string', start, end, 0);
            scanTemplates(tokens, val, start);
            return;
        }
        if(/^(?:-?\d+(?:\.\d+)?|true|false|null|~)$/.test(val)) {
            addToken(tokens, 'hl-number', start, end, 0);
            return;
        }
        addToken(tokens, 'hl-string', start, end, 0);
        scanTemplates(tokens, val, start);
    }

    function tokenizeYaml(text) {
        const tokens = [];
        const lines = text.split('\n');
        let offset = 0;

        for(let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();

            if(trimmed.startsWith('#')) {
                const hashIdx = line.indexOf('#');
                addToken(tokens, 'hl-comment', offset + hashIdx, offset + line.length, 0);
                offset += line.length + 1;
                continue;
            }

            if(trimmed === '---' || trimmed === '...') {
                const lead = line.search(/\S/);
                addToken(tokens, 'hl-punct', offset + lead, offset + lead + trimmed.length, 0);
                offset += line.length + 1;
                continue;
            }

            let cursor = line.search(/\S/);
            if(cursor < 0) {
                offset += line.length + 1;
                continue;
            }

            if(line.slice(cursor, cursor + 2) === '- ' || line.slice(cursor) === '-') {
                addToken(tokens, 'hl-punct', offset + cursor, offset + cursor + 1, 0);
                cursor += 1;
                while(cursor < line.length && line[cursor] === ' ') {
                    cursor++;
                }
            }

            const rest = line.slice(cursor);
            const commentIdx = findInlineComment(rest);
            const codePart = commentIdx > -1 ? rest.slice(0, commentIdx) : rest;
            if(commentIdx > -1) {
                addToken(tokens, 'hl-comment', offset + cursor + commentIdx, offset + line.length, 0);
            }

            const keyMatch = /^([A-Za-z0-9_.-]+)(\s*:)(?=\s|$)/.exec(codePart);
            if(keyMatch) {
                const keyStart = offset + cursor;
                const keyEnd = keyStart + keyMatch[1].length;
                const colonIdx = keyEnd + keyMatch[2].indexOf(':');
                addToken(tokens, 'hl-key', keyStart, keyEnd, 0);
                addToken(tokens, 'hl-punct', colonIdx, colonIdx + 1, 0);

                const afterColon = codePart.slice(keyMatch[0].length);
                classifyYamlValue(tokens, afterColon, offset + cursor + keyMatch[0].length);
            } else if(codePart.trim().length > 0) {
                classifyYamlValue(tokens, codePart, offset + cursor);
            }

            offset += line.length + 1;
        }

        return tokens;
    }

    function tokenizeJson(text) {
        const tokens = [];
        const re = /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\],:]/g;
        let m;

        while((m = re.exec(text)) !== null) {
            const val = m[0];
            const start = m.index;
            const end = start + val.length;
            if(val.startsWith('"')) {
                const isKey = text.slice(end).match(/^\s*:/);
                addToken(tokens, isKey ? 'hl-key' : 'hl-string', start, end, 0);
            } else if(/^[{}\[\],:]$/.test(val)) {
                addToken(tokens, 'hl-punct', start, end, 0);
            } else {
                addToken(tokens, 'hl-number', start, end, 0);
            }
        }

        return tokens;
    }

    function tokenizeHtml(text) {
        const tokens = [];
        const tagRe = /(<\/?)([A-Za-z][A-Za-z0-9-]*)([\s\S]*?)(\/?>)/g;
        let m;

        while((m = tagRe.exec(text)) !== null) {
            let pos = m.index;
            addToken(tokens, 'hl-punct', pos, pos + m[1].length, 0);
            pos += m[1].length;
            addToken(tokens, 'hl-tag', pos, pos + m[2].length, 0);
            pos += m[2].length;

            const attrs = m[3];
            const attrRe = /([A-Za-z_:][A-Za-z0-9_.:-]*)(=)("[^"]*"|'[^']*')/g;
            let am;
            while((am = attrRe.exec(attrs)) !== null) {
                const aStart = pos + am.index;
                addToken(tokens, 'hl-key', aStart, aStart + am[1].length, 0);
                const eqStart = aStart + am[1].length;
                addToken(tokens, 'hl-punct', eqStart, eqStart + 1, 0);
                const valStart = eqStart + 1;
                addToken(tokens, 'hl-string', valStart, valStart + am[3].length, 0);
            }

            const closeStart = pos + attrs.length;
            addToken(tokens, 'hl-punct', closeStart, closeStart + m[4].length, 0);
        }

        return tokens;
    }

    function findHclInlineComment(str) {
        let quote = '';
        for(let i = 0; i < str.length; i++) {
            const ch = str[i];
            if(quote) {
                if(ch === '\\') {
                    i++;
                    continue;
                }
                if(ch === quote) {
                    quote = '';
                }
                continue;
            }
            if(ch === '"' || ch === '\'') {
                quote = ch;
                continue;
            }
            if(ch === '#' || (ch === '/' && str[i + 1] === '/')) {
                return i;
            }
        }
        return -1;
    }

    function tokenizeHcl(text) {
        const tokens = [];
        const lines = text.split('\n');
        let offset = 0;

        for(let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lead = line.search(/\S/);
            if(lead < 0) {
                offset += line.length + 1;
                continue;
            }

            const rest = line.slice(lead);
            if(rest.startsWith('#') || rest.startsWith('//')) {
                addToken(tokens, 'hl-comment', offset + lead, offset + line.length, 0);
                offset += line.length + 1;
                continue;
            }

            const commentIdx = findHclInlineComment(rest);
            const codePart = commentIdx > -1 ? rest.slice(0, commentIdx) : rest;
            if(commentIdx > -1) {
                addToken(tokens, 'hl-comment', offset + lead + commentIdx, offset + line.length, 0);
            }

            const codeBase = offset + lead;
            const trimmedCode = codePart.replace(/\s+$/, '');
            const blockMatch = /^([A-Za-z_][A-Za-z0-9_-]*)((?:\s+(?:"(?:\\.|[^"\\])*"|[A-Za-z_][A-Za-z0-9_-]*))*)\s*(\{)$/.exec(trimmedCode);

            if(blockMatch) {
                addToken(tokens, 'hl-tag', codeBase, codeBase + blockMatch[1].length, 0);
                const labels = blockMatch[2];
                const labelBase = codeBase + blockMatch[1].length;
                const labelRe = /"(?:\\.|[^"\\])*"|[A-Za-z_][A-Za-z0-9_-]*/g;
                let lm;
                while((lm = labelRe.exec(labels)) !== null) {
                    const tokType = lm[0].startsWith('"') ? 'hl-string' : 'hl-key';
                    addToken(tokens, tokType, labelBase + lm.index, labelBase + lm.index + lm[0].length, 0);
                }
                const bracePos = codeBase + trimmedCode.length - 1;
                addToken(tokens, 'hl-punct', bracePos, bracePos + 1, 0);
                offset += line.length + 1;
                continue;
            }

            const attrMatch = /^([A-Za-z_][A-Za-z0-9_-]*)(\s*)(=)(\s*)([\s\S]*)$/.exec(trimmedCode);
            if(attrMatch) {
                addToken(tokens, 'hl-key', codeBase, codeBase + attrMatch[1].length, 0);
                const eqPos = codeBase + attrMatch[1].length + attrMatch[2].length;
                addToken(tokens, 'hl-punct', eqPos, eqPos + 1, 0);

                const valStr = attrMatch[5];
                const valBase = eqPos + 1 + attrMatch[4].length;
                if(valStr === '{' || valStr === '[' || valStr === '{}' || valStr === '[]') {
                    addToken(tokens, 'hl-punct', valBase, valBase + valStr.length, 0);
                } else if(valStr.startsWith('[') || valStr.startsWith('{')) {
                    const inlineRe = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?|\b(?:true|false|null)\b|[{}\[\],]/g;
                    let im;
                    while((im = inlineRe.exec(valStr)) !== null) {
                        const tokType = im[0].startsWith('"') ? 'hl-string' : (/^[{}\[\],]$/.test(im[0]) ? 'hl-punct' : 'hl-number');
                        addToken(tokens, tokType, valBase + im.index, valBase + im.index + im[0].length, 0);
                    }
                } else if(/^"(?:\\.|[^"\\])*"$/.test(valStr)) {
                    addToken(tokens, 'hl-string', valBase, valBase + valStr.length, 0);
                } else if(/^(?:-?\d+(?:\.\d+)?|true|false|null)$/.test(valStr)) {
                    addToken(tokens, 'hl-number', valBase, valBase + valStr.length, 0);
                } else if(valStr.length > 0) {
                    addToken(tokens, 'hl-string', valBase, valBase + valStr.length, 0);
                }
                offset += line.length + 1;
                continue;
            }

            const punctRe = /"(?:\\.|[^"\\])*"|[{}\[\],]/g;
            let pm;
            while((pm = punctRe.exec(trimmedCode)) !== null) {
                const tokType = pm[0].startsWith('"') ? 'hl-string' : 'hl-punct';
                addToken(tokens, tokType, codeBase + pm.index, codeBase + pm.index + pm[0].length, 0);
            }

            offset += line.length + 1;
        }

        return tokens;
    }

    function tokenizeBash(text) {
        const tokens = [];
        const lines = text.split('\n');
        let offset = 0;

        for(let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lead = line.search(/\S/);
            if(lead < 0) {
                offset += line.length + 1;
                continue;
            }

            const rest = line.slice(lead);
            if(rest.startsWith('#')) {
                addToken(tokens, 'hl-comment', offset + lead, offset + line.length, 0);
                offset += line.length + 1;
                continue;
            }

            const re = /#[^\n]*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\s--?[A-Za-z0-9_-]+(?:=)?|(?:^|\s)(?:kubectl|helm|docker|git|curl|export|npx|npm|node|go|terraform|tofu|nomad|aws)(?=\s|$)|[\\|]/g;
            let m;
            while((m = re.exec(line)) !== null) {
                const raw = m[0];
                const start = offset + m.index;
                const end = start + raw.length;
                if(raw.startsWith('#')) {
                    addToken(tokens, 'hl-comment', start, end, 0);
                } else if(raw.startsWith('"') || raw.startsWith('\'')) {
                    addToken(tokens, 'hl-string', start, end, 0);
                } else if(/^\s-/.test(raw)) {
                    const flagLead = raw.search(/\S/);
                    addToken(tokens, 'hl-key', start + flagLead, end, 0);
                } else if(raw === '\\' || raw === '|') {
                    addToken(tokens, 'hl-punct', start, end, 0);
                } else {
                    const cmdLead = raw.search(/\S/);
                    addToken(tokens, 'hl-tag', start + (cmdLead > 0 ? cmdLead : 0), end, 0);
                }
            }

            offset += line.length + 1;
        }

        return tokens;
    }

    function tokenize(lang, text) {
        if(lang === 'yaml' || lang === 'yml') {
            return tokenizeYaml(text);
        }
        if(lang === 'json') {
            return tokenizeJson(text);
        }
        if(lang === 'html') {
            return tokenizeHtml(text);
        }
        if(lang === 'hcl' || lang === 'tf' || lang === 'tfvars') {
            return tokenizeHcl(text);
        }
        if(lang === 'bash' || lang === 'sh' || lang === 'shell') {
            return tokenizeBash(text);
        }
        return [];
    }

    function collectTextNodes(root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        let node = walker.nextNode();
        while(node) {
            nodes.push(node);
            node = walker.nextNode();
        }
        return nodes;
    }

    function getLanguage(codeEl) {
        const match = /language-([a-z0-9_-]+)/i.exec(codeEl.className);
        return match ? match[1].toLowerCase() : '';
    }

    if(window.CSS && CSS.highlights) {
        const rangesByType = new Map();
        const priorityByType = new Map();
        TOKEN_TYPES.forEach(type => {
            rangesByType.set(type, []);
            priorityByType.set(type, type === 'hl-template' ? 1 : 0);
        });

        codeBlocks.forEach(code => {
            const lang = getLanguage(code);
            if(!lang) {
                return;
            }
            const nodes = collectTextNodes(code);
            nodes.forEach(textNode => {
                const text = textNode.textContent || '';
                const tokens = tokenize(lang, text);
                tokens.forEach(tok => {
                    const range = new Range();
                    range.setStart(textNode, tok.start);
                    range.setEnd(textNode, tok.end);
                    const bucket = rangesByType.get(tok.type);
                    if(bucket) {
                        bucket.push(range);
                    }
                });
            });
        });

        //clear previous highlights before registering updated ranges
        CSS.highlights.clear();
        rangesByType.forEach((ranges, type) => {
            if(ranges.length < 1) {
                return;
            }
            const hl = new Highlight(...ranges);
            hl.priority = priorityByType.get(type) || 0;
            CSS.highlights.set(type, hl);
        });
        return;
    }

    //fallback for browsers without CSS Custom Highlight API
    function resolveNonOverlapping(tokens) {
        const sorted = tokens.slice().sort((a, b) => a.start - b.start || b.priority - a.priority || b.end - a.end);
        const out = [];
        for(let i = 0; i < sorted.length; i++) {
            const tok = sorted[i];
            if(out.length < 1) {
                out.push(tok);
                continue;
            }
            const prev = out[out.length - 1];
            if(tok.start >= prev.end) {
                out.push(tok);
            } else if(tok.priority > prev.priority && tok.end <= prev.end) {
                out.pop();
                if(tok.start > prev.start) {
                    out.push({type: prev.type, start: prev.start, end: tok.start, priority: prev.priority});
                }
                out.push(tok);
                if(tok.end < prev.end) {
                    out.push({type: prev.type, start: tok.end, end: prev.end, priority: prev.priority});
                }
            }
        }
        return out;
    }

    codeBlocks.forEach(code => {
        const lang = getLanguage(code);
        if(!lang) {
            return;
        }
        const nodes = collectTextNodes(code);
        nodes.forEach(textNode => {
            const text = textNode.textContent || '';
            const tokens = resolveNonOverlapping(tokenize(lang, text));
            if(tokens.length < 1) {
                return;
            }
            const frag = document.createDocumentFragment();
            let cursor = 0;
            tokens.forEach(tok => {
                if(tok.start > cursor) {
                    frag.append(text.slice(cursor, tok.start));
                }
                const span = document.createElement('span');
                span.className = tok.type;
                span.textContent = text.slice(tok.start, tok.end);
                frag.append(span);
                cursor = tok.end;
            });
            if(cursor < text.length) {
                frag.append(text.slice(cursor));
            }
            textNode.replaceWith(frag);
        });
    });
}

export function renderHighlighterScript() {
    return `  (${initSyntaxHighlights.toString()})();`;
}
