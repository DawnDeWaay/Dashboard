'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { handleSpotifyCallback } from '@/lib/spotify';

export default function SpotifyCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await handleSpotifyCallback(window.location.search);
        if (!cancelled) router.replace('/');
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unknown error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (error) {
    return (
      <main style={{ padding: 24 }}>
        <h1>Spotify sign-in failed</h1>
        <p style={{ color: 'crimson' }}>{error}</p>
        <a href='/sign-in'>Try again</a>
      </main>
    );
  }

  return (
    <main style={{ padding: 24 }}>
      <p>Signing you in to Spotify…</p>
    </main>
  );
}
