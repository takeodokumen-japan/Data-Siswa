/**
 * Utility for detecting and parsing exported chat history from WhatsApp and LINE.
 */

export interface ParsedChatMessage {
  id: string;
  date?: string;
  time?: string;
  sender: string;
  content: string;
  isSystem: boolean;
  raw: string;
}

export interface ChatParseResult {
  isChat: boolean;
  platform: 'whatsapp' | 'line' | 'generic';
  title?: string;
  participants: string[];
  totalMessages: number;
  messages: ParsedChatMessage[];
}

/**
 * Regex patterns for WhatsApp chat export formats:
 * - [12/05/24, 09:30:15] Name: Message
 * - [12/05/2024, 09.30.15] Name: Message
 * - 12/05/2024, 09:30 - Name: Message
 * - 12/5/24, 9:30 AM - Name: Message
 */
const WA_BRACKET_REGEX =
  /^\[(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}),?\s+(\d{1,2}[:.]\d{1,2}(?:[:.]\d{1,2})?(?:\s*[APap][Mm])?)\]\s+([^:]+):\s+(.*)$/;

const WA_DASH_REGEX =
  /^(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}),?\s+(\d{1,2}[:.]\d{1,2}(?:\s*[APap][Mm])?)\s+-\s+([^:]+):\s+(.*)$/;

const WA_SYSTEM_REGEX =
  /^(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}),?\s+(\d{1,2}[:.]\d{1,2}(?:\s*[APap][Mm])?)\s+-\s+(.*)$/;

/**
 * Regex patterns for LINE chat export formats:
 * - [LINE] Chat history with Name
 * - 2026/12/04 Friday / 2026.12.04
 * - 16:05	Name	Message OR 16:05 Name Message
 */
const LINE_TIME_TAB_REGEX = /^(\d{1,2}:\d{2})\t([^\t]+)\t(.*)$/;
const LINE_TIME_SPACE_REGEX = /^(\d{1,2}:\d{2})\s+([A-Za-z0-9_\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\uFF00-\uFFEF\u4E00-\u9FAF\s]+?)\s{2,}(.*)$/;
const LINE_DATE_HEADER_REGEX = /^(\d{4}[/. -]\d{1,2}[/. -]\d{1,2}(?:\s+[A-Za-z]+)?)$/;

export function parseChatHistory(rawText: string): ChatParseResult {
  const lines = rawText.split(/\r?\n/);
  if (lines.length === 0) {
    return {
      isChat: false,
      platform: 'generic',
      participants: [],
      totalMessages: 0,
      messages: [],
    };
  }

  // Quick platform signature detection
  const first50Lines = lines.slice(0, 50).join('\n');
  const isLineSignature =
    first50Lines.includes('[LINE]') ||
    first50Lines.includes('Chat history with') ||
    first50Lines.includes('Saved on:');

  const isWaSignature =
    first50Lines.includes('Messages and calls are end-to-end encrypted') ||
    WA_BRACKET_REGEX.test(lines[0]) ||
    WA_BRACKET_REGEX.test(lines[1] || '') ||
    WA_DASH_REGEX.test(lines[0]) ||
    WA_DASH_REGEX.test(lines[1] || '');

  if (isLineSignature) {
    return parseLineChat(lines);
  }

  // Attempt WhatsApp parse
  const waResult = parseWhatsAppChat(lines);
  if (waResult.isChat) {
    return waResult;
  }

  // If not explicitly detected, try LINE fallback
  const lineFallback = parseLineChat(lines);
  if (lineFallback.isChat) {
    return lineFallback;
  }

  return {
    isChat: false,
    platform: 'generic',
    participants: [],
    totalMessages: 0,
    messages: [],
  };
}

function parseWhatsAppChat(lines: string[]): ChatParseResult {
  const messages: ParsedChatMessage[] = [];
  const participantsSet = new Set<string>();
  let matchCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;

    const bracketMatch = line.match(WA_BRACKET_REGEX);
    if (bracketMatch) {
      matchCount++;
      const [, date, time, sender, content] = bracketMatch;
      const cleanSender = sender.trim();
      participantsSet.add(cleanSender);
      messages.push({
        id: `wa_${messages.length + 1}`,
        date,
        time,
        sender: cleanSender,
        content,
        isSystem: false,
        raw: line,
      });
      continue;
    }

    const dashMatch = line.match(WA_DASH_REGEX);
    if (dashMatch) {
      matchCount++;
      const [, date, time, sender, content] = dashMatch;
      const cleanSender = sender.trim();
      participantsSet.add(cleanSender);
      messages.push({
        id: `wa_${messages.length + 1}`,
        date,
        time,
        sender: cleanSender,
        content,
        isSystem: false,
        raw: line,
      });
      continue;
    }

    const systemMatch = line.match(WA_SYSTEM_REGEX);
    if (systemMatch) {
      matchCount++;
      const [, date, time, content] = systemMatch;
      messages.push({
        id: `wa_${messages.length + 1}`,
        date,
        time,
        sender: 'Sistem',
        content,
        isSystem: true,
        raw: line,
      });
      continue;
    }

    // Multiline continuation of previous message
    if (messages.length > 0) {
      messages[messages.length - 1].content += `\n${line}`;
    }
  }

  // If at least 2 chat message patterns matched, classify as WhatsApp
  const isChat = matchCount >= 2;
  return {
    isChat,
    platform: 'whatsapp',
    title: 'Riwayat Obrolan WhatsApp',
    participants: Array.from(participantsSet),
    totalMessages: messages.filter((m) => !m.isSystem).length,
    messages,
  };
}

function parseLineChat(lines: string[]): ChatParseResult {
  const messages: ParsedChatMessage[] = [];
  const participantsSet = new Set<string>();
  let matchCount = 0;
  let currentDate = '';
  let chatTitle = 'Riwayat Obrolan LINE';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;

    if (line.includes('[LINE]') && line.includes('Chat history with')) {
      chatTitle = line.replace(/\[LINE\]\s*/i, '').trim();
      continue;
    }

    if (line.startsWith('Saved on:')) {
      continue;
    }

    // Date header line
    const dateMatch = line.match(LINE_DATE_HEADER_REGEX);
    if (dateMatch) {
      currentDate = dateMatch[1];
      continue;
    }

    // Tab separated line: 16:05	Sender	Content
    const tabMatch = line.match(LINE_TIME_TAB_REGEX);
    if (tabMatch) {
      matchCount++;
      const [, time, sender, content] = tabMatch;
      const cleanSender = sender.trim();
      participantsSet.add(cleanSender);
      messages.push({
        id: `line_${messages.length + 1}`,
        date: currentDate,
        time,
        sender: cleanSender,
        content,
        isSystem: false,
        raw: line,
      });
      continue;
    }

    // Space separated line
    const spaceMatch = line.match(LINE_TIME_SPACE_REGEX);
    if (spaceMatch) {
      matchCount++;
      const [, time, sender, content] = spaceMatch;
      const cleanSender = sender.trim();
      participantsSet.add(cleanSender);
      messages.push({
        id: `line_${messages.length + 1}`,
        date: currentDate,
        time,
        sender: cleanSender,
        content,
        isSystem: false,
        raw: line,
      });
      continue;
    }

    // Multiline continuation
    if (messages.length > 0) {
      messages[messages.length - 1].content += `\n${line}`;
    }
  }

  const isChat = matchCount >= 2;
  return {
    isChat,
    platform: 'line',
    title: chatTitle,
    participants: Array.from(participantsSet),
    totalMessages: messages.length,
    messages,
  };
}
