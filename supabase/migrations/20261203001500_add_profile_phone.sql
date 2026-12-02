-- Add optional phone column (E.164 format) to public.profiles safely and idempotently.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone text;

CREATE INDEX IF NOT EXISTS idx_profiles_phone
  ON public.profiles (phone)
  WHERE phone IS NOT NULL;
