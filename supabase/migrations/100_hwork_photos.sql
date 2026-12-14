-- 100 H WORK 서술형 사진 답안 (2026-12-09 원장님 "백지테스트에는 학생이 사진을 업로드하는 기능이 필요합니다")
--   · 문항 정보(hwork_homeworks.data.items[q])에 photo:true 가 있는 서술형(essay) 문항은 학생이 종이에 쓴 답을
--     사진으로 올린다(wkly 주간지 '백지 테스트'가 처음). 저장소 버킷 대신 표에 작게 줄인 그림(data URL)을 둔다
--     — 질문 대기열(024)과 같은 방식. 학생은 제출 열쇠(id·key)로만 넣고·보고·지운다.
--   · hwork_answer_photos(sub_id → hwork_submissions 지우면 함께, q, data, w, h) — 교사(authenticated)는 읽기·지우기,
--     공개 키는 함수로만. 문항마다 3장, 한 장 1,500,000자(약 1.1MB)까지.
--   · hwork_meta(p) — 098 본문 그대로 + 문항마다 photo 를 돌려준다.
-- 다시 실행해도 안전하다. 020·067·068·098 을 다시 돌리면 hwork_meta 가 옛 본문으로 돌아가니 그 뒤 100 도.

create table if not exists public.hwork_answer_photos (
  id bigserial primary key,
  sub_id bigint not null references public.hwork_submissions(id) on delete cascade,
  q text not null,
  data text not null check (data ~ '^data:image/(jpeg|png|webp);base64,' and char_length(data) <= 1500000),
  w int, h int,
  created_at timestamptz not null default now()
);
create index if not exists hwork_answer_photos_sub on public.hwork_answer_photos (sub_id, q, id);
alter table public.hwork_answer_photos enable row level security;
drop policy if exists teacher_all on public.hwork_answer_photos;
create policy teacher_all on public.hwork_answer_photos for all to authenticated using (true) with check (true);
revoke all on public.hwork_answer_photos from anon, authenticated;
grant select, delete on public.hwork_answer_photos to authenticated;
do $$ begin
  if to_regprocedure('private.audit_attach(text)') is not null then perform private.audit_attach('hwork_answer_photos'); end if;
end $$;

-- 학생: 사진 목록(그림 포함)
create or replace function public.hwork_photo_list(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.hwork_submissions;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  return jsonb_build_object('ok', true, 'photos', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'q', x.q, 'data', x.data, 'w', x.w, 'h', x.h, 'at', x.created_at) order by x.id)
    from hwork_answer_photos x where x.sub_id = s.id), '[]'::jsonb));
end $$;

-- 학생: 사진 한 장 올리기 — 서술형 문항만
create or replace function public.hwork_photo_put(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.hwork_submissions; q text := btrim(coalesce(p->>'q','')); d text := coalesce(p->>'data','');
        n int; v_id bigint;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  if not (s.detail ? q) then return jsonb_build_object('ok', false, 'error', '없는 문항입니다.', 'reason', 'q'); end if;
  if coalesce(s.detail->q->>'type','') <> 'essay' then return jsonb_build_object('ok', false, 'error', '서술형 문항에만 사진을 올릴 수 있어요.', 'reason', 'type'); end if;
  if d !~ '^data:image/(jpeg|png|webp);base64,' then return jsonb_build_object('ok', false, 'error', '그림 파일이 아닙니다.', 'reason', 'data'); end if;
  if char_length(d) > 1500000 then return jsonb_build_object('ok', false, 'error', '사진이 너무 큽니다.', 'reason', 'big'); end if;
  select count(*) into n from hwork_answer_photos where sub_id = s.id and hwork_answer_photos.q = btrim(coalesce(p->>'q',''));
  if n >= 3 then return jsonb_build_object('ok', false, 'error', '한 문항에 사진은 3장까지예요.', 'reason', 'many'); end if;
  insert into hwork_answer_photos (sub_id, q, data, w, h)
  values (s.id, q, d,
          case when coalesce(p->>'w','') ~ '^\d{1,5}$' then (p->>'w')::int end,
          case when coalesce(p->>'h','') ~ '^\d{1,5}$' then (p->>'h')::int end)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- 학생: 내가 올린 사진 지우기
create or replace function public.hwork_photo_del(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.hwork_submissions; n int;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  delete from hwork_answer_photos where sub_id = s.id and id = case when coalesce(p->>'pid','') ~ '^\d+$' then (p->>'pid')::bigint else -1 end;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end $$;

revoke all on function public.hwork_photo_list(jsonb), public.hwork_photo_put(jsonb), public.hwork_photo_del(jsonb) from public;
grant execute on function public.hwork_photo_list(jsonb), public.hwork_photo_put(jsonb), public.hwork_photo_del(jsonb) to anon, authenticated;

create or replace function public.hwork_meta(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t text := coalesce(p->>'teacher',''); c text := coalesce(p->>'code','');
        hw record; d text; items jsonb; gb boolean; rs boolean;
begin
  select * into hw from hwork_homeworks where teacher = t and code = c limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'H WORK을 찾을 수 없습니다: ' || t || ' / ' || c);
  end if;
  if hw.data is null or hw.data = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', '정답 데이터(C칸)가 비어 있습니다.');
  end if;
  select coalesce(jsonb_object_agg(k, jsonb_strip_nulls(jsonb_build_object('type', v->>'type', 'btns', v->'btns', 'grid', v->'grid',
           'photo', case when v->>'photo' = 'true' then true end))), '{}'::jsonb)
    into items from jsonb_each(coalesce(hw.data->'items','{}'::jsonb)) e(k, v);
  d := hwork_due_(hw.due);
  gb := coalesce(jsonb_typeof(hw.data->'bank') = 'object', false);
  rs := (not gb) and exists (select 1 from hwork_src_items s where s.code = hw.code and s.active);
  return jsonb_build_object('ok', true, 'meta', jsonb_build_object(
    'teacher', coalesce(nullif(hw.data->>'teacher',''), t),
    'code', coalesce(nullif(hw.data->>'code',''), c),
    'count', case when coalesce(hw.data->>'count','') ~ '^\d+$' then (hw.data->>'count')::int else 0 end,
    'schools', coalesce(hw.data->'schools','[]'::jsonb),
    'items', items, 'due', d, 'closed', hwork_closed_(d),
    'bank', gb or rs,
    'style', case when gb then 'gbank' when rs then 'real' else '' end));
end $$;

grant execute on function public.hwork_meta(jsonb) to anon, authenticated;
