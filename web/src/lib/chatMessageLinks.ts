export type ChatLinkTextPart =
  | {type: 'text'; value: string}
  | {type: 'link'; value: string; href: string};

/** Match http(s) and bare www. URLs in notes plaintext. */
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"'\\]+/gi;

const TRAILING_PUNCT = /[.,;:!?)]+$/;

export function hrefForChatUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const candidate = trimmed.toLowerCase().startsWith('www.')
    ? `https://${trimmed}`
    : trimmed;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function splitMatchedUrl(matched: string): {core: string; trailing: string} {
  const punct = matched.match(TRAILING_PUNCT);
  if (!punct) {
    return {core: matched, trailing: ''};
  }
  const trailing = punct[0];
  const core = matched.slice(0, matched.length - trailing.length);
  return {core, trailing};
}

export function splitTextWithLinks(text: string): ChatLinkTextPart[] {
  if (!text) {
    return [];
  }

  const parts: ChatLinkTextPart[] = [];
  let lastIndex = 0;
  URL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = URL_PATTERN.exec(text)) !== null) {
    const raw = match[0] ?? '';
    const {core} = splitMatchedUrl(raw);
    const href = hrefForChatUrl(core);
    if (!href || !core) {
      // Skip invalid match but do not stall the regex cursor.
      continue;
    }

    if (match.index > lastIndex) {
      parts.push({type: 'text', value: text.slice(lastIndex, match.index)});
    }
    parts.push({type: 'link', value: core, href});
    // Leave trailing punctuation (stripped from core) for the next text slice.
    lastIndex = match.index + core.length;
  }

  if (lastIndex < text.length) {
    parts.push({type: 'text', value: text.slice(lastIndex)});
  }

  return parts.length > 0 ? parts : [{type: 'text', value: text}];
}
