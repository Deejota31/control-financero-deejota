-- Comprobantes en cuarentena que siguen en su ruta original (el movimiento falló o la cuarentena se marcó por SQL): el mantenimiento los mueve,
-- para que ninguna copia en caché siga sirviéndolos. Solo lectura; no modifica datos. Reversión: drop function.
create function public.listar_cuarentena_pendiente() returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select l.bucket, l.path from public.legacy_receipts l
  join storage.objects o on o.id = l.object_id and o.bucket_id = l.bucket and o.name = l.path
  where l.review_status = 'rejected';
$$;
revoke all on function public.listar_cuarentena_pendiente() from public, anon, authenticated;
grant execute on function public.listar_cuarentena_pendiente() to service_role;
