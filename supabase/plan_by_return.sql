-- Plan by expected return (applied 2026-11-09): at most jackpot_cap % of the monthly budget on Power 6/55 + Mega 6/45 tickets.
alter table vietlott_settings add column jackpot_cap smallint not null default 30 check (jackpot_cap between 0 and 100);
