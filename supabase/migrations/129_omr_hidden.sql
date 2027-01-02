-- 129 · 주말 실전 모의고사 회차 숨김 (2027-01-03 원장님 "2026년의 모의고사 결과는 숨김처리")
-- omr_exams.hidden 이 참인 회차는 학생 OMR 회차 목록과 학생 성적표에서 빠진다. 답안·성적 기록은 그대로다.
-- 선생님 화면(허브 출제·성적 관리·회차 분석)은 표를 직접 읽어 [숨긴 회차 보기]로 본다.
-- 017 을 다시 돌리면 129 도 다시 돌릴 것.
-- 2026년 회차 20개(seq 55 = 2028 시즌1 1차 앞까지)는 열을 처음 만들 때 한 번만 숨긴다 — 다시 돌려도 선생님이 바꾼 값을 덮지 않는다.
do $do$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'omr_exams' and column_name = 'hidden') then
    alter table public.omr_exams add column hidden boolean not null default false;
    update public.omr_exams set hidden = true where seq < 55;
  end if;
end $do$;

create or replace function public.omr_exam_list()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'mode', mode) order by seq), '[]'::jsonb)
  from omr_exams where not hidden
$$;

create or replace function public.omr_student_reports(p jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_name   text := trim(coalesce(p->>'name', ''));
  v_school text := trim(coalesce(p->>'school', ''));
  v_id     text := trim(coalesce(p->>'id', ''));
  v_uniq   boolean := coalesce(p->>'uniq', '') = '1';
  r record;
  packs jsonb := '{}'::jsonb;   -- 회차 데이터 캐시 (회차마다 한 번만 파싱)
  pack jsonb; rep jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  if v_name = '' then
    return jsonb_build_object('result', 'success', 'reports', '[]'::jsonb);
  end if;
  for r in
    select * from omr_responses
    where trim(name) = v_name
      and (v_school = '' or trim(school) = '' or signup_school_match(school, v_school))
      and (v_uniq or trim(student_id) = '' or v_id = '' or trim(student_id) = v_id)
    order by submitted_at desc, id desc
  loop
    if packs ? r.exam then
      pack := packs->r.exam;
    else
      select data::jsonb into pack from omr_exams where name = r.exam and not hidden;
      if pack is null then continue; end if;   -- 정답 없는 옛 회차는 건너뜀 (백엔드와 동일)
      packs := packs || jsonb_build_object(r.exam, pack);
    end if;
    rep := omr_score_build_(pack, jsonb_build_object(
      'examName', r.exam, 'examDate', r.exam_date, 'name', r.name, 'school', r.school,
      'grade', r.grade, 'subject', r.subject, 'answers', r.answers));
    if not (rep->>'ok')::boolean then continue; end if;
    v_out := v_out || jsonb_build_object(
      'examName', r.exam, 'examDate', r.exam_date,
      'subject', rep->'student'->>'subject', 'school', r.school, 'grade', r.grade,
      'got', rep->'result'->'got', 'level', rep->'result'->>'grade',
      'cuts', rep->'exam'->'cuts', 'areas', rep->'result'->'areas',
      'total', rep->'result'->'total', 'detail', rep->'result'->'detail',
      'submittedAt', to_char(r.submitted_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI:SS'));
  end loop;
  return jsonb_build_object('result', 'success', 'reports', v_out);
end $$;
