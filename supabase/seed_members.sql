-- Seed initial member emails allowed to submit manual draw sources
insert into vietlott_members (email) values
  ('anh.trinh@phoenix-dx.com'),
  ('zintaen@gmail.com')
on conflict (email) do nothing;
