-- 099: 시간표 반 정원 (2026-12-04 원장님 "실제 시간표에 정원칸 도입")
-- 정원(cap)은 반마다 선택 값. 화면(timetable.html seatHtml)이 명단 수와 비교해 '여석 n·마감·정원 초과'를 보여 준다.
-- 권한·정책은 tt_classes 그대로(교사 계정). 다시 돌려도 안전.
alter table public.tt_classes add column if not exists cap integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tt_classes_cap_check') then
    alter table public.tt_classes add constraint tt_classes_cap_check check (cap is null or (cap between 1 and 99));
  end if;
end $$;
