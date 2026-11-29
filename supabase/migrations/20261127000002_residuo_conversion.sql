-- Fondos multimoneda · residuo de conversión. Un remanente contable pequeño (p. ej. S/ 0.01 a 3.70) equivale a US$ 0.00 en un fondo en dólares;
-- la restricción exigía un importe nominal mayor que cero y el gasto completo se rechazaba al guardarse.
-- Se admite 0.00 nominal SOLO en fondos que no son en soles: la imputación conserva su importe contable y la conciliación no cambia.
-- No modifica datos. Reversión: restaurar `fund_amount > 0` (antes, comprobar que no existan filas con 0).
alter table public.expense_fund_allocations drop constraint if exists allocations_fund_amount_valid;
alter table public.expense_fund_allocations add constraint allocations_fund_amount_valid
  check (fund_amount >= 0 and (fund_currency <> 'PEN' or (fund_amount = amount and fund_amount > 0)));
