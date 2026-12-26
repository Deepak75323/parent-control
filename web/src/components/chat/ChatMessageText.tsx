import {splitMessageText} from '../../lib/chatMentions';
import {splitTextWithLinks} from '../../lib/chatMessageLinks';
import {isStickerOnlyMessage} from '../../lib/chatStickerCatalog';

type Props = {
  text: string;
  mentionTokens: string[];
  edited?: boolean;
  /** When true (chat decrypted), turn URLs into blue clickable links. */
  linkify?: boolean;
};

export function ChatMessageText({
  text,
  mentionTokens,
  edited = false,
  linkify = false,
}: Props) {
  const parts = splitMessageText(text, mentionTokens);
  const sticker = !edited && isStickerOnlyMessage(text);

  return (
    <p className={sticker ? 'chat-message-body chat-message-body--sticker' : 'chat-message-body'}>
      {parts.map((part, index) =>
        part.type === 'mention' ? (
          <span
            key={`${part.value}-${index}`}
            className={part.known ? 'chat-message-mention' : 'chat-message-mention chat-message-mention--unknown'}>
            {part.value}
          </span>
        ) : linkify ? (
          <span key={`text-${index}`}>
            {splitTextWithLinks(part.value).map((linkPart, linkIndex) =>
              linkPart.type === 'link' ? (
                <a
                  key={`link-${index}-${linkIndex}`}
                  className="chat-message-link"
                  href={linkPart.href}
                  target="_blank"
                  rel="noopener noreferrer">
                  {linkPart.value}
                </a>
              ) : (
                <span key={`plain-${index}-${linkIndex}`}>{linkPart.value}</span>
              ),
            )}
          </span>
        ) : (
          <span key={`text-${index}`}>{part.value}</span>
        ),
      )}
      {edited ? <span className="chat-message-edited"> (edited)</span> : null}
    </p>
  );
}
