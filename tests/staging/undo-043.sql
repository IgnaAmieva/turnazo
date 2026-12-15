begin;
set local lock_timeout = '5s';
drop trigger booking_start_lock on public.bookings;
drop function public.lock_booking_start();
commit;
