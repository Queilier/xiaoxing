import { lexer } from 'marked';
import './public/reply-format.js';
export const markdownToPlainText = text => globalThis.XiaoxingReplyFormat.plain(text, lexer);
export const renderReplyMarkdown = text => globalThis.XiaoxingReplyFormat.render(text, lexer);
