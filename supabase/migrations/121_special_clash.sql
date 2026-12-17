-- 121: 특강끼리 시간이 겹치는 반은 함께 신청할 수 없다 (2026-12-17 원장님 "네 막아요" — 고1 문법 B반·고전시가 B반이 목 2:00~4:00으로 겹침)
-- 겹침 = 두 특강 기간이 겹치고, 같은 요일이고, 시간이 겹침(시간 표기는 timetable.html mins()/minsEnd()와 같은 규칙).
-- 학생(sc_pick)·외부(sc_apply)만 막는다. 외부 신청은 한 반이라도 막히면(마감·겹침·닫힘) 이번에 고른 반을 모두 되돌린다. 선생님이 넣는 sc_signup_add 는 막지 않는다(선생님 판단). 120 의 두 함수를 같은 본문 + 겹침 확인으로 다시 정의.

-- '2:00' → 14:00, '12:00' → 12:00, '10:00' → 10:00, '오전7:00' → 7:00, '밤10:00' → 22:00
create or replace function public.sc_min_(t text)
returns int language plpgsql immutable set search_path = '' as $$
declare s text := btrim(coalesce(t,'')); am boolean := s like '오전%'; night boolean := s like '밤%'; h int; m int;
begin
  s := regexp_replace(s, '^(오전|밤)\s*', '');
  h := coalesce(nullif(split_part(s, ':', 1), '')::int, 0); m := coalesce(nullif(split_part(s, ':', 2), '')::int, 0);
  if am then return (case when h = 12 then 0 else h end) * 60 + m; end if;
  if night then return (case when h = 12 then 24 else h + 12 end) * 60 + m; end if;
  if h < 10 then h := h + 12; end if;
  return h * 60 + m;
exception when others then return null;
end $$;

-- 이 반과 겹치는, 그 학생이 이미 신청한 다른 특강 반 — '특강 이름 반' 또는 null
create or replace function public.sc_clash_(v_class bigint, v_student bigint, v_name text, v_phone text)
returns text language sql stable security definer set search_path = '' as $$
  with me as (
    select k.*, c.starts, c.ends, public.sc_min_(k.start_time) s0,
           public.sc_min_(k.end_time) + case when public.sc_min_(k.end_time) <= public.sc_min_(k.start_time) then 720 else 0 end e0
      from public.sc_classes k join public.sc_courses c on c.id = k.course_id where k.id = v_class)
  select oc.title || ' ' || ok.label
    from public.sc_signups s
    join public.sc_classes ok on ok.id = s.class_id
    join public.sc_courses oc on oc.id = s.course_id, me
   where s.course_id <> me.course_id
     and ((v_student is not null and s.student_id = v_student) or (v_student is null and s.ext and s.name = v_name and s.phone_parent = v_phone))
     and ok.day = me.day and oc.starts <= me.ends and me.starts <= oc.ends
     and public.sc_min_(ok.start_time) < me.e0
     and me.s0 < public.sc_min_(ok.end_time) + case when public.sc_min_(ok.end_time) <= public.sc_min_(ok.start_time) then 720 else 0 end
   order by s.id limit 1
$$;
revoke all on function public.sc_min_(text) from public;
grant execute on function public.sc_min_(text) to anon, authenticated;
revoke all on function public.sc_clash_(bigint, bigint, text, text) from public, anon, authenticated;

create or replace function public.sc_pick(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.students; c public.sc_courses; k public.sc_classes; s public.sc_signups;
        v_course bigint := (p->>'course_id')::bigint; v_cls bigint := nullif(p->>'class_id','')::bigint; n int; v_clash text;
begin
  me := public.review_me_(p);
  if me.id is null then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  if btrim(coalesce(me.enrolled,'')) ~* '^(퇴원|n|no|off|x|중단|비재원|졸업)$' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  perform pg_advisory_xact_lock(hashtext('sc:' || v_course));
  select * into c from public.sc_courses where id = v_course;
  if c.id is null or not c.open then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if cardinality(c.grades) > 0 and not (public.sc_grade_(me.grade) = any(c.grades)) then
    return jsonb_build_object('ok', false, 'error', 'not_target');
  end if;
  select * into s from public.sc_signups where course_id = c.id and student_id = me.id;
  if v_cls is null then
    if s.id is not null then
      perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, '특강 신청 · 학생');
      delete from public.sc_signups where id = s.id;
    end if;
    return public.sc_mine(p);
  end if;
  select * into k from public.sc_classes where id = v_cls and course_id = c.id;
  if k.id is null then return jsonb_build_object('ok', false, 'error', 'bad_class'); end if;
  if s.id is not null and s.class_id = k.id then return public.sc_mine(p); end if;
  select count(*) into n from public.sc_signups where class_id = k.id;
  if n >= k.cap then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  v_clash := public.sc_clash_(k.id, me.id, '', '');
  if v_clash is not null then return jsonb_build_object('ok', false, 'error', 'clash', 'with', v_clash); end if;
  if s.id is not null then
    perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, '특강 신청 · 학생');
    update public.sc_signups set class_id = k.id, by = '학생', updated_at = now() where id = s.id returning * into s;
  else
    insert into public.sc_signups (course_id, class_id, student_id, name, school, grade, phone_parent, phone_student, token, by)
    values (c.id, k.id, me.id, me.name, coalesce(me.school,''), coalesce(me.grade,''), coalesce(me.phone_parent1,''),
            coalesce(me.phone_student,''), me.name, '학생') returning * into s;
  end if;
  perform public.sc_roster_(k.tt_class_id, s.token, true, '특강 신청 · 학생');
  return public.sc_mine(p);
end $$;

create or replace function public.sc_apply(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(p->>'name','')), 20);
  v_school text := left(btrim(coalesce(p->>'school','')), 30);
  v_grade text := left(btrim(coalesce(p->>'grade','')), 10);
  v_pp text := regexp_replace(coalesce(p->>'phone_parent',''), '[^0-9]', '', 'g');
  v_ps text := regexp_replace(coalesce(p->>'phone_student',''), '[^0-9]', '', 'g');
  v_today date := (now() at time zone 'Asia/Seoul')::date; v_y int := extract(year from v_today)::int; v_d1 date; v_mon date; v_year int;
  c public.sc_courses; k public.sc_classes; s public.sc_signups; v_tok text; v_fmt text; n int; i int := 1; x jsonb; v_out jsonb := '[]'::jsonb;
  v_w bigint; v_line text := ''; v_clash text;
begin
  if coalesce(p->>'website','') <> '' then return jsonb_build_object('ok', true, 'items', '[]'::jsonb); end if;
  if v_name !~ '^[가-힣A-Za-z ]{2,20}$' then return jsonb_build_object('ok', false, 'error', 'no_name'); end if;
  if v_pp !~ '^01[0-9]{8,9}$' then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if v_ps <> '' and v_ps !~ '^01[0-9]{8,9}$' then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if jsonb_typeof(p->'picks') <> 'array' or jsonb_array_length(p->'picks') = 0 then return jsonb_build_object('ok', false, 'error', 'no_pick'); end if;
  v_fmt := regexp_replace(v_pp, '^(01[0-9])([0-9]{3,4})([0-9]{4})$', '\1-\2-\3');
  perform pg_advisory_xact_lock(hashtext('sc_apply:' || v_pp));
  if (select count(*) from public.sc_signups where ext and phone_parent = v_fmt and created_at > now() - interval '1 day') >= 8
     or (select count(*) from public.sc_signups where ext and created_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  begin   -- 한 반이라도 막히면 이번 신청을 모두 되돌린다(앞에서 넣은 반이 남지 않게)
  for x in select * from jsonb_array_elements(p->'picks') loop
    select * into k from public.sc_classes where id = (x->>'class_id')::bigint;
    if k.id is null then raise exception using errcode = 'P0SC1', message = jsonb_build_object('ok', false, 'error', 'bad_class')::text; end if;
    perform pg_advisory_xact_lock(hashtext('sc:' || k.course_id));
    select * into c from public.sc_courses where id = k.course_id;
    if not c.open or not c.ext then raise exception using errcode = 'P0SC1', message = jsonb_build_object('ok', false, 'error', 'closed', 'course', c.title)::text; end if;
    select * into s from public.sc_signups where course_id = c.id and ext and name = v_name and phone_parent = v_fmt;
    if s.id is not null and s.class_id = k.id then
      v_out := v_out || jsonb_build_object('course', c.title, 'class', k.label, 'already', true); continue;
    end if;
    select count(*) into n from public.sc_signups where class_id = k.id;
    if n >= k.cap then raise exception using errcode = 'P0SC1', message = jsonb_build_object('ok', false, 'error', 'full', 'course', c.title, 'class', k.label)::text; end if;
    v_clash := public.sc_clash_(k.id, null, v_name, v_fmt);
    if v_clash is not null then raise exception using errcode = 'P0SC1', message = jsonb_build_object('ok', false, 'error', 'clash', 'course', c.title, 'class', k.label, 'with', v_clash)::text; end if;
    if s.id is not null then
      perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, '특강 신청 · 외부');
      update public.sc_signups set class_id = k.id, updated_at = now() where id = s.id returning * into s;
    else
      v_tok := v_name || '(체험)';
      while exists (select 1 from public.sc_signups t where t.class_id = k.id and t.token = v_tok)
         or exists (select 1 from public.tt_classes t where t.book = '정규' and t.class_id = k.tt_class_id
                     and v_tok = any(regexp_split_to_array(btrim(t.roster), '\s+'))) loop
        i := i + 1; v_tok := v_name || '(체험' || i || ')';
      end loop;
      insert into public.sc_signups (course_id, class_id, ext, name, school, grade, phone_parent, phone_student, token, by)
      values (c.id, k.id, true, v_name, v_school, v_grade, v_fmt,
              case when v_ps <> '' then regexp_replace(v_ps, '^(01[0-9])([0-9]{3,4})([0-9]{4})$', '\1-\2-\3') else '' end,
              v_tok, '외부 신청') returning * into s;
    end if;
    perform public.sc_roster_(k.tt_class_id, s.token, true, '특강 신청 · 외부');
    v_out := v_out || jsonb_build_object('course', c.title, 'class', k.label, 'when', k.day || ' ' || k.start_time || '~' || k.end_time);
    v_line := concat_ws(', ', nullif(v_line, ''), c.title || ' ' || k.label);
  end loop;
  -- 대기 슈스 예비 명단에도 한 줄(같은 이름·번호가 이미 있으면 메모만 덧붙임)
  if v_line <> '' then
    v_d1 := make_date(v_y, 12, 1);
    v_mon := v_d1 + ((8 - extract(isodow from v_d1)::int) % 7) + 7;
    v_year := case when v_today >= v_mon then v_y + 1 else v_y end;
    select w.id into v_w from public.student_waitlist w
     where w.kind = '예비' and w.name = v_name and regexp_replace(w.phone_parent, '[^0-9]', '', 'g') = v_pp order by w.id desc limit 1;
    if v_w is null then
      insert into public.student_waitlist (kind, name, year, grade, school, phone_parent, memo, author_name, updated_by_name, cs_stage, cs_via, cs_note, cs_log)
      values ('예비', v_name, v_year, case when v_grade ~ '^(초[1-6]|중[1-3]|고[1-3])$' then v_grade else '' end, v_school, v_fmt,
              left('특강 신청: ' || v_line, 300), '특강 신청', '특강 신청', '문의', '기타', left('특강 신청: ' || v_line, 2000),
              jsonb_build_array(jsonb_build_object('at', to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'), 'by', '특강 신청', 'what', '특강 신청: ' || v_line)));
    else
      update public.student_waitlist set memo = left(concat_ws(' · ', nullif(memo, ''), '특강 신청: ' || v_line), 300), updated_at = now()
       where id = v_w;
    end if;
  end if;
  exception when sqlstate 'P0SC1' then
    return sqlerrm::jsonb;
  end;
  return jsonb_build_object('ok', true, 'items', v_out);
end $$;
