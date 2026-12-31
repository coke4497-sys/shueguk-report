-- 128 — 특강 신청 뒤 학생 화면에서 취소·반 옮기기 막기 (2026-12-31 원장님)
-- "취소하면 하나하나 확인해야 알 수 있어요 … 취소는 학원 또는 선생님에게 전화로 · 취소가 안되도록" + 반 옮기기도 막기.
-- sc_pick = 121 본문(실제 DB 와 같음 확인) + 이미 신청한 특강이면 취소(class_id 빈 값)·다른 반 모두 'locked'.
-- 같은 반을 다시 누르면 그대로 sc_mine. 선생님 sc_signup_drop·sc_signup_add 는 그대로.
-- 121 을 다시 돌리면 128 도.
create or replace function public.sc_pick(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    if s.id is not null then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
    return public.sc_mine(p);
  end if;
  select * into k from public.sc_classes where id = v_cls and course_id = c.id;
  if k.id is null then return jsonb_build_object('ok', false, 'error', 'bad_class'); end if;
  if s.id is not null and s.class_id = k.id then return public.sc_mine(p); end if;
  if s.id is not null then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  select count(*) into n from public.sc_signups where class_id = k.id;
  if n >= k.cap then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  v_clash := public.sc_clash_(k.id, me.id, '', '');
  if v_clash is not null then return jsonb_build_object('ok', false, 'error', 'clash', 'with', v_clash); end if;
  insert into public.sc_signups (course_id, class_id, student_id, name, school, grade, phone_parent, phone_student, token, by)
  values (c.id, k.id, me.id, me.name, coalesce(me.school,''), coalesce(me.grade,''), coalesce(me.phone_parent1,''),
          coalesce(me.phone_student,''), me.name, '학생') returning * into s;
  perform public.sc_roster_(k.tt_class_id, s.token, true, '특강 신청 · 학생');
  return public.sc_mine(p);
end $function$;
