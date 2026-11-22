-- Idempotent sends: the client generates a UUID per outgoing message so a retry after a
-- timeout or dropped connection returns the original message instead of creating a duplicate.
ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS client_message_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_messages_sender_client_message
  ON chat_messages (sender_user_id, client_message_id)
  WHERE client_message_id IS NOT NULL;
