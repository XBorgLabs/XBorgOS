-- Lets a card be saved with the Touch grass background. Changes no rows.
begin;
alter table public.cards drop constraint if exists cards_background_check;
alter table public.cards add constraint cards_background_check
  check (background in ('mist','chrome','warp','neural','swirl','eclipse','plume','aurora','rays','horizon','grass'));
commit;
