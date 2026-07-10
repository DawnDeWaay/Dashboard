'use client';

import { useQuery } from '@tanstack/react-query';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Schema } from '@/amplify/data/resource';
import outputs from '@/amplify_outputs.json';
import { getMyPlaylists, getMyProfile, isSpotifyAuthenticated, logoutSpotify } from '@/lib/spotify';

Amplify.configure(outputs);

export default function App() {
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    setAuthed(isSpotifyAuthenticated());
  }, []);

  const profile = useQuery({
    queryKey: ['spotify', 'me'],
    queryFn: getMyProfile,
    enabled: authed,
  });

  const playlists = useQuery({
    queryKey: ['spotify', 'playlists'],
    queryFn: () => getMyPlaylists(50),
    enabled: authed,
  });

  if (!authed) {
    return (
      <main style={{ padding: 24 }}>
        <h1>Dashboard</h1>
        <p>
          <Link href='/sign-in'>Log in with Spotify</Link> to see your playlists.
        </p>
      </main>
    );
  }

  return (
    <main style={{ padding: 24 }}>
      <header
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}
      >
        <h1>
          {profile.data?.display_name
            ? `${profile.data.display_name}'s playlists`
            : 'Your playlists'}
        </h1>
        <button
          type='button'
          onClick={() => {
            logoutSpotify();
            setAuthed(false);
          }}
        >
          Log out
        </button>
      </header>

      {playlists.isLoading && <p>Loading playlists…</p>}
      {playlists.isError && (
        <p style={{ color: 'crimson' }}>
          {playlists.error instanceof Error ? playlists.error.message : 'Failed to load playlists'}
        </p>
      )}

      {playlists.data && (
        <ul
          style={{
            listStyle: 'none',
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            gap: 16,
          }}
        >
          {playlists.data.items.map((p) => (
            <li key={p.id} style={{ border: '1px solid #eee', borderRadius: 8, padding: 12 }}>
              {p.images[0] && (
                <img
                  src={p.images[0].url}
                  alt=''
                  style={{
                    width: '100%',
                    aspectRatio: '1 / 1',
                    objectFit: 'cover',
                    borderRadius: 4,
                  }}
                />
              )}
              <div style={{ marginTop: 8, fontWeight: 600 }}>
                <a href={p.external_urls.spotify} target='_blank' rel='noreferrer'>
                  {p.name}
                </a>
              </div>
              <div style={{ fontSize: 12, color: '#666' }}>
                {p.tracks.total} tracks · by {p.owner.display_name}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
