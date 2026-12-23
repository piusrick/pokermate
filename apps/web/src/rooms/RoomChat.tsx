import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CHAT_MAX } from '@pokermate/protocol';
import { input, primary, section } from '../settings/ui';
import { useRoom } from './store';

/** Text chat with everyone in the room. Messages are plain text; addresses never become links. */
export function RoomChat() {
  const { t } = useTranslation();
  const chat = useRoom((s) => s.chat);
  const me = useRoom((s) => s.playerId);
  const draft = useRoom((s) => s.chatDraft);
  const sending = useRoom((s) => s.chatSending);
  const connected = useRoom((s) => s.connected);
  const tooFast = useRoom((s) => s.error === 'chatTooFast');
  const setDraft = useRoom((s) => s.setChatDraft);
  const sendChat = useRoom((s) => s.sendChat);
  const markSeen = useRoom((s) => s.markChatSeen);
  const list = useRef<HTMLDivElement>(null);
  /** Follow new messages, unless the player has scrolled up to read older ones. */
  const follow = useRef(true);

  useEffect(() => {
    markSeen();
    const el = list.current;
    if (el && (follow.current || chat.at(-1)?.playerId === me)) el.scrollTop = el.scrollHeight;
  }, [chat, me, markSeen]);

  return (
    <section className={section} aria-labelledby="room-chat" data-testid="room-chat">
      <h2 id="room-chat" className="mb-2 text-sm font-semibold text-ink">
        {t('rooms.chat.title')}
      </h2>
      <div
        ref={list}
        role="log"
        aria-labelledby="room-chat"
        tabIndex={0}
        className="max-h-56 overflow-y-auto rounded-lg text-sm focus-visible:outline-3 focus-visible:outline-accent"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {chat.length === 0 ? (
          <p className="text-muted">{t('rooms.chat.empty')}</p>
        ) : (
          <ul className="space-y-1">
            {chat.map((m) => (
              <li key={m.id} className="break-words text-ink">
                <span
                  className={`mr-1.5 font-semibold ${m.playerId === me ? 'text-accent-strong' : ''}`}
                >
                  {m.playerId === me ? t('table.you') : m.nickname}
                </span>
                {m.text}
              </li>
            ))}
          </ul>
        )}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          sendChat();
        }}
      >
        <input
          type="text"
          aria-label={t('rooms.chat.label')}
          placeholder={t('rooms.chat.label')}
          className={`${input} min-w-0 flex-1`}
          maxLength={CHAT_MAX}
          autoComplete="off"
          enterKeyHint="send"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Keys typed here belong to the chat. Without this, Enter would also bet on your turn.
            e.stopPropagation();
            if (e.key === 'Escape') e.currentTarget.blur();
          }}
        />
        <button
          type="submit"
          className={primary}
          disabled={!connected || sending || draft.trim() === ''}
        >
          {t('rooms.chat.send')}
        </button>
      </form>
      {tooFast && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t('rooms.errors.chatTooFast')}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">{t('rooms.chat.note')}</p>
    </section>
  );
}
