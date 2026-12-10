-- Fuso do país, para as regras de horário dos blocos
--
-- O motor trabalha em UTC. Sem saber o deslocamento local, "disparar às 09:00"
-- sairia às 10:00 em Angola. Padrão 60 = UTC+1.

ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS timezone_offset_minutes integer NOT NULL DEFAULT 60;

COMMENT ON COLUMN public.system_settings.timezone_offset_minutes IS
  'Deslocamento do fuso local em relação ao UTC, em minutos. Angola (WAT) = 60.';
