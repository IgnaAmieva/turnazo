'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

interface Props {
  courtId: string;
  date: string;
}

export default function AvailabilityWatcher({ courtId, date }: Props) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    // El aviso puede llegar un instante antes de que el servidor borre la caché
    // corta de turnos (20 s): se refresca ya y otra vez a los 2 s.
    const timers: ReturnType<typeof setTimeout>[] = [];
    const refresh = () => {
      router.refresh();
      timers.push(setTimeout(() => router.refresh(), 2000));
    };

    const channel = supabase
      .channel(`bookings:court:${courtId}:${date}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'bookings',
          filter: `court_id=eq.${courtId}`,
        },
        refresh
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'bookings',
          filter: `court_id=eq.${courtId}`,
        },
        refresh
      )
      .subscribe();

    return () => {
      timers.forEach(clearTimeout);
      supabase.removeChannel(channel);
    };
  }, [courtId, date, router]);

  return null;
}
