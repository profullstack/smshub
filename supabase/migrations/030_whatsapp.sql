-- WhatsApp on a smshub number, through Telnyx and Meta's official Business API.
-- Nobody installs the WhatsApp app: messages are threads in the same inbox.
--
-- A WhatsApp thread and an SMS thread with the same person on the same number
-- are separate conversations, told apart by channel.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms', 'whatsapp'));

-- image, video, audio, document or sticker; null means an MMS picture as before.
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_type TEXT;

-- Connection state per number. Written by the server only: owners may read
-- their row, but month_count is what caps free replies on our Telnyx account.
CREATE TABLE IF NOT EXISTS public.whatsapp_lines (
  phone_number_id UUID PRIMARY KEY REFERENCES public.phone_numbers(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'connected', 'disconnected')),
  detail          TEXT,
  signup_id       TEXT,
  connected_at    TIMESTAMPTZ,
  month           TEXT,
  month_count     INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_lines_user ON public.whatsapp_lines(user_id);

ALTER TABLE public.whatsapp_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_lines FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_lines TO authenticated;
GRANT ALL ON public.whatsapp_lines TO service_role;
DROP POLICY IF EXISTS "Owners read their WhatsApp lines" ON public.whatsapp_lines;
CREATE POLICY "Owners read their WhatsApp lines" ON public.whatsapp_lines FOR SELECT USING (auth.uid() = user_id);

-- Take one send from this month's allowance; false when it is used up. One
-- statement, so parallel sends cannot pass the cap.
CREATE OR REPLACE FUNCTION public.whatsapp_take(p_number UUID, p_cap INTEGER) RETURNS BOOLEAN
LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  WITH m AS (SELECT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM') AS cur),
  u AS (
    UPDATE whatsapp_lines w
       SET month_count = CASE WHEN w.month = m.cur THEN w.month_count + 1 ELSE 1 END,
           month = m.cur
      FROM m
     WHERE w.phone_number_id = p_number
       AND p_cap > 0
       AND (w.month IS DISTINCT FROM m.cur OR w.month_count < p_cap)
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM u);
$$;
REVOKE ALL ON FUNCTION public.whatsapp_take(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_take(UUID, INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
