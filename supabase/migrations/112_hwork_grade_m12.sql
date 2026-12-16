-- 112 · H WORK 학년 담당 — 중1·중2 = 박예솔·남주혜 (2026-12-16 원장님). 111 의 표에 두 줄을 더한다(hw-teacher.js WKLY_GRADE 와 두 벌).
create or replace function private.hwork_grade_teachers_(g text, ts text) returns text[]
language sql immutable as $$
  select case private.hwork_grade_key_(g, ts)
    when '고3' then array['이수경','배선주','우현정']
    when '고2' then array['김현지','김덕기','이한슬','남주혜']
    when '고1' then array['김지원','이승연','김사명','남주혜']
    when '중3' then array['이은지','박예솔']
    when '중2' then array['박예솔','남주혜']
    when '중1' then array['박예솔','남주혜']
    else array[]::text[] end
$$;
revoke all on function private.hwork_grade_teachers_(text, text) from public, anon, authenticated;
