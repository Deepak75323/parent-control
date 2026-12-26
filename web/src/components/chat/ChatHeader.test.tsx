import {describe, expect, it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {ChatHeader} from './ChatHeader';
import type {ChatRoomSummary} from '../../types/api';

const room: ChatRoomSummary = {
  id: 'r1',
  name: 'Notes',
  ownerUserId: 'u1',
  owner: true,
  myRole: 'OWNER',
  muted: false,
  canDecrypt: true,
  memberCount: 2,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  unreadCount: 0,
};

describe('ChatHeader refresh', () => {
  it('shows a refresh button when onRefresh is provided', () => {
    const html = renderToStaticMarkup(
      <ChatHeader room={room} menuActions={[]} onRefresh={() => undefined} />,
    );
    expect(html).toContain('aria-label="Refresh notes"');
  });

  it('hides the refresh button when onRefresh is omitted', () => {
    const html = renderToStaticMarkup(<ChatHeader room={room} menuActions={[]} />);
    expect(html).not.toContain('Refresh notes');
  });

  it('marks the refresh button busy while notes are reloading', () => {
    const html = renderToStaticMarkup(
      <ChatHeader
        room={room}
        menuActions={[]}
        onRefresh={() => undefined}
        refreshing
      />,
    );
    expect(html).toContain('aria-label="Refresh notes"');
    expect(html).toContain('aria-busy="true"');
  });
});
