'use client';

import { useState } from 'react';
import { loginWithSpotify } from '@/lib/spotify';

const SignInPage = () => {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSpotifyLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginWithSpotify();
    } catch (e) {
      setLoading(false);
      setError(e instanceof Error ? e.message : 'Failed to start Spotify login');
    }
  };

  return (
    <main
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        gap: 16,
        padding: 24,
      }}
    >
      <h1>Sign in</h1>
      <button
        type='button'
        onClick={handleSpotifyLogin}
        disabled={loading}
        style={{
          background: '#1DB954',
          color: 'white',
          border: 'none',
          borderRadius: 999,
          padding: '12px 24px',
          fontSize: 16,
          fontWeight: 600,
          cursor: loading ? 'default' : 'pointer',
        }}
      >
        {loading ? 'Redirecting…' : 'Log in with Spotify'}
      </button>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </main>
  );
};

export default SignInPage;
