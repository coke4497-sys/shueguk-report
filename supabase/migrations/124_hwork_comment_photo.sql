-- 124: H WORK 과제 댓글에 학생 사진 (2026-12-20 원장님 "과제댓글에서 학생은 이렇게 사진을 첨부할 수 없나요?" → "네")
-- hwork_photo_put = 100 본문 + 문항 번호 '0'(과제 전체 댓글)도 받는다 — 서술형 확인 없이, 과제마다 5장까지.
-- 서술형 문항은 종전대로 3장. 목록·지우기(hwork_photo_list·del)는 q 를 가리지 않아 그대로.
CREATE OR REPLACE FUNCTION public.hwork_photo_put(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.hwork_submissions; q text := btrim(coalesce(p->>'q','')); d text := coalesce(p->>'data','');
        n int; v_id bigint; lim int := 3;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  if q = '0' then
    lim := 5;
  else
    if not (s.detail ? q) then return jsonb_build_object('ok', false, 'error', '없는 문항입니다.', 'reason', 'q'); end if;
    if coalesce(s.detail->q->>'type','') <> 'essay' then return jsonb_build_object('ok', false, 'error', '서술형 문항에만 사진을 올릴 수 있어요.', 'reason', 'type'); end if;
  end if;
  if d !~ '^data:image/(jpeg|png|webp);base64,' then return jsonb_build_object('ok', false, 'error', '그림 파일이 아닙니다.', 'reason', 'data'); end if;
  if char_length(d) > 1500000 then return jsonb_build_object('ok', false, 'error', '사진이 너무 큽니다.', 'reason', 'big'); end if;
  select count(*) into n from hwork_answer_photos x where x.sub_id = s.id and x.q = btrim(coalesce(p->>'q',''));
  if n >= lim then return jsonb_build_object('ok', false, 'error', case when q = '0' then '과제 댓글 사진은 5장까지예요.' else '한 문항에 사진은 3장까지예요.' end, 'reason', 'many'); end if;
  insert into hwork_answer_photos (sub_id, q, data, w, h)
  values (s.id, q, d,
          case when coalesce(p->>'w','') ~ '^\d{1,5}$' then (p->>'w')::int end,
          case when coalesce(p->>'h','') ~ '^\d{1,5}$' then (p->>'h')::int end)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;
