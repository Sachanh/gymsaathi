-- Owners can see (and therefore delete or replace) their own uploads through the Storage API.
-- Public reads of image URLs do not need a SELECT policy, so listing stays private to the owner.
create policy media_select_own on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
