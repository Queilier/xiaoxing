import { markdownToPlainText } from './reply-format.js';
import { VIDEO_MATERIALS } from './video-materials.js';
export const QUESTION_FOLLOWUP = '你还有什么想说的吗？';

export function buildFormalMessages(systemPrompt, currentTopic, question, history = []) {
  return [
    { role: 'system', content: systemPrompt.trim() + (currentTopic ? `\n当前视频主题：${currentTopic}` : '') + (VIDEO_MATERIALS[currentTopic] ? `\n视频背景资料（用于理解提问，按需参考，不必主动复述）：\n${VIDEO_MATERIALS[currentTopic]}` : '') },
    ...(Array.isArray(history) ? history : []).slice(-10)
      .filter(item => item && (!item.phase || item.phase === 'formal') && ['user', 'assistant'].includes(item.role) && typeof item.text === 'string')
      .map(item => ({ role: item.role, content: item.text })),
    { role: 'user', content: question },
  ];
}

export function finishFormalAnswer(rawReply) {
  if (typeof rawReply !== 'string' || !rawReply.trim()) throw new Error('OpenAI 没有返回有效的文字回复。');
  const answer = rawReply.replace(/\[(ADVANCE_TO_NEXT_TOPIC|END_ACTIVITY|ALL_TOPICS_DONE)\]/g, '').trim();
  // Ignore closing quotation marks / Markdown decoration only for the ending check.
  // Keep the actual model answer unchanged, including its own final question.
  const endsWithQuestion = /[？?][\s”’"'」』）)\]】*_`~]*$/u.test(markdownToPlainText(answer));
  if (endsWithQuestion) return answer;
  return answer ? `${answer}\n\n${QUESTION_FOLLOWUP}` : QUESTION_FOLLOWUP;
}
