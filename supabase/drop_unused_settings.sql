-- 11/2026: the payment fee is chosen per purchase (stored on the ticket) and the Power + Mega cap was dropped; no frontend
-- has read these columns since the plan wizard. Apply after that frontend is live.
alter table vietlott_settings drop column if exists fee_pct, drop column if exists jackpot_cap;
