-- ============================================================
-- 098 · wkly shueguk 수업교재 PDF (2026-11-30 원장님 — 스캔한 교재 PDF 를 wkly 수업교재 칸에 그대로 넣기)
--   · 비공개 버킷 wkly-files — 경로 f/<무작위>.pdf, 파일당 50MB. 원래 이름·쪽 범위는 wkly_issues.slots 항목에.
--   · 선생님(authenticated)만 읽고 쓴다, 공개 키(anon)는 접근 없음(015 규칙). 재실행 안전.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('wkly-files', 'wkly-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists wkly_files_teacher on storage.objects;
create policy wkly_files_teacher on storage.objects for all to authenticated
  using (bucket_id = 'wkly-files') with check (bucket_id = 'wkly-files');
