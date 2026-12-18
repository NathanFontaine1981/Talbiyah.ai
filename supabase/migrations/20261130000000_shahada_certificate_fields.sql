-- Certificate of Embracing Islam: admin-entered fields for the shahada register.
-- Additive and idempotent. Used to populate the personalised certificate PDF
-- (declaration date comes from the existing shahada_date column).

ALTER TABLE public.shahada_requests
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS authenticator_name text,
  ADD COLUMN IF NOT EXISTS witness_1_name text,
  ADD COLUMN IF NOT EXISTS witness_2_name text;

COMMENT ON COLUMN public.shahada_requests.date_of_birth IS 'Declarer date of birth, printed on the Certificate of Embracing Islam (admin-entered).';
COMMENT ON COLUMN public.shahada_requests.authenticator_name IS 'Authenticator name printed on the certificate (admin-entered; signature added physically).';
COMMENT ON COLUMN public.shahada_requests.witness_1_name IS 'Witness 1 name printed on the certificate (admin-entered).';
COMMENT ON COLUMN public.shahada_requests.witness_2_name IS 'Witness 2 name printed on the certificate (admin-entered).';
