// Whitelisted rendering: model HTML is escaped, links cannot execute scripts.
globalThis.XiaoxingReplyFormat = (() => {
  const decode = text => String(text).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, value) => {
    const named = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ' };
    if (value[0] !== '#') return named[value.toLowerCase()] || all;
    const number = value[1].toLowerCase() === 'x' ? parseInt(value.slice(2),16) : parseInt(value.slice(1),10);
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : all;
  });
  const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function walk(tokens, html) {
    return tokens.map(t => {
      const inner = () => t.tokens ? walk(t.tokens, html) : (html ? escape(decode(t.text || '')) : decode(t.text || ''));
      const block = (tag, body) => html ? `<${tag}>${body}</${tag}>` : body + '\n';
      switch(t.type) {
        case 'space': return html ? '' : '\n';
        case 'strong': return html ? `<strong>${inner()}</strong>` : inner();
        case 'em': return html ? `<em>${inner()}</em>` : inner();
        case 'del': return html ? `<del>${inner()}</del>` : inner();
        case 'heading': return block('h' + Math.min(6,t.depth),inner());
        case 'paragraph': return block('p',inner());
        case 'blockquote': return block('blockquote',inner());
        case 'list': return block(t.ordered ? 'ol' : 'ul',t.items.map(item => block('li',walk(item.tokens,html))).join(''));
        case 'link': {
          const label = inner();
          return html && /^(https?:|mailto:)/i.test(decode(t.href || '')) ? `<a href="${escape(t.href)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
        }
        case 'image': return html ? escape(decode(t.text || '')) : decode(t.text || '');
        case 'code': return html ? `<pre><code>${escape(t.text)}</code></pre>` : t.text + '\n';
        case 'codespan': return html ? `<code>${escape(t.text)}</code>` : t.text;
        case 'br': return html ? '<br>' : '\n';
        case 'hr': return html ? '<hr>' : '\n';
        case 'html': return html ? escape(t.text) : decode(t.text.replace(/<[^>]*>/g,''));
        case 'table': {
          const rows = [t.header,...t.rows];
          return html ? '<table>' + rows.map((row,i) => '<tr>' + row.map(cell => `<${i ? 'td' : 'th'}>${walk(cell.tokens,true)}</${i ? 'td' : 'th'}>`).join('') + '</tr>').join('') + '</table>' : rows.map(row => row.map(cell=>walk(cell.tokens,false)).join('，')).join('\n') + '\n';
        }
        default: return inner();
      }
    }).join('');
  }
  function tokens(text, lexer) { return (lexer || globalThis.marked.lexer)(String(text)); }
  return {
    render: (text, lexer) => walk(tokens(text,lexer),true),
    plain: (text, lexer) => walk(tokens(text,lexer),false).replace(/\n{3,}/g,'\n\n').trim()
  };
})();
