'use client';

/**
 * Spotify OAuth (Authorization Code with PKCE) + lightweight API helpers.
 *
 * Required environment variables (in `.env.local`):
 *   NEXT_PUBLIC_SPOTIFY_CLIENT_ID     - your Spotify app client id
 *   NEXT_PUBLIC_SPOTIFY_REDIRECT_URI  - e.g. http://localhost:3000/callback
 *
 * Register the same redirect URI in the Spotify Developer Dashboard.
 */

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_BASE = 'https://api.spotify.com/v1';

const STORAGE_KEYS = {
  accessToken: 'spotify_access_token',
  refreshToken: 'spotify_refresh_token',
  expiresAt: 'spotify_expires_at',
  codeVerifier: 'spotify_code_verifier',
  state: 'spotify_auth_state',
} as const;

// Scopes needed to read the user's playlists and library.
const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
  'user-read-email',
  'user-read-private',
].join(' ');

type TokenResponse = {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token?: string;
  scope: string;
};

function getEnv() {
  const clientId = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID;
  const redirectUri = process.env.NEXT_PUBLIC_SPOTIFY_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    throw new Error(
      'Missing Spotify env vars. Set NEXT_PUBLIC_SPOTIFY_CLIENT_ID and NEXT_PUBLIC_SPOTIFY_REDIRECT_URI in .env.local.'
    );
  }
  return { clientId, redirectUri };
}

function base64UrlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let str = '';
  for (const b of arr) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(length: number): string {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return base64UrlEncode(arr).slice(0, length);
}

async function sha256(input: string): Promise<ArrayBuffer> {
  const data = new TextEncoder().encode(input);
  return crypto.subtle.digest('SHA-256', data);
}

/** Kick off the login redirect. */
export async function loginWithSpotify(): Promise<void> {
  const { clientId, redirectUri } = getEnv();

  const codeVerifier = randomString(64);
  const codeChallenge = base64UrlEncode(await sha256(codeVerifier));
  const state = randomString(16);

  sessionStorage.setItem(STORAGE_KEYS.codeVerifier, codeVerifier);
  sessionStorage.setItem(STORAGE_KEYS.state, state);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: redirectUri,
    state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
  });

  window.location.assign(`${AUTH_URL}?${params.toString()}`);
}

/** Exchange the ?code returned by Spotify for tokens. Call from the callback page. */
export async function handleSpotifyCallback(search: string): Promise<void> {
  const { clientId, redirectUri } = getEnv();
  const params = new URLSearchParams(search);

  const error = params.get('error');
  if (error) throw new Error(`Spotify auth error: ${error}`);

  const code = params.get('code');
  const returnedState = params.get('state');
  const savedState = sessionStorage.getItem(STORAGE_KEYS.state);
  const codeVerifier = sessionStorage.getItem(STORAGE_KEYS.codeVerifier);

  if (!code) throw new Error('Missing `code` in Spotify callback.');
  if (!returnedState || returnedState !== savedState) {
    throw new Error('State mismatch in Spotify callback.');
  }
  if (!codeVerifier) throw new Error('Missing PKCE code verifier.');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) throw new Error(`Token exchange failed: ${res.status} ${await res.text()}`);

  const token = (await res.json()) as TokenResponse;
  persistToken(token);

  sessionStorage.removeItem(STORAGE_KEYS.codeVerifier);
  sessionStorage.removeItem(STORAGE_KEYS.state);
}

function persistToken(token: TokenResponse): void {
  const expiresAt = Date.now() + token.expires_in * 1000;
  localStorage.setItem(STORAGE_KEYS.accessToken, token.access_token);
  localStorage.setItem(STORAGE_KEYS.expiresAt, String(expiresAt));
  if (token.refresh_token) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, token.refresh_token);
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEYS.accessToken);
}

export function isSpotifyAuthenticated(): boolean {
  return !!getStoredAccessToken();
}

export function logoutSpotify(): void {
  for (const key of Object.values(STORAGE_KEYS)) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
}

async function refreshAccessToken(): Promise<string> {
  const { clientId } = getEnv();
  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
  if (!refreshToken) throw new Error('No Spotify refresh token available.');

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) throw new Error(`Refresh failed: ${res.status} ${await res.text()}`);

  const token = (await res.json()) as TokenResponse;
  persistToken(token);
  return token.access_token;
}

async function getValidAccessToken(): Promise<string> {
  const token = getStoredAccessToken();
  const expiresAt = Number(localStorage.getItem(STORAGE_KEYS.expiresAt) ?? '0');
  // Refresh 60s before expiry.
  if (token && Date.now() < expiresAt - 60_000) return token;
  return refreshAccessToken();
}

/** Authenticated GET against the Spotify Web API. */
export async function spotifyFetch<T>(path: string): Promise<T> {
  const token = await getValidAccessToken();
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    // Token may have been revoked; force refresh once.
    const refreshed = await refreshAccessToken();
    const retry = await fetch(url, { headers: { Authorization: `Bearer ${refreshed}` } });
    if (!retry.ok) throw new Error(`Spotify API error: ${retry.status}`);
    return retry.json() as Promise<T>;
  }
  if (!res.ok) throw new Error(`Spotify API error: ${res.status}`);
  return res.json() as Promise<T>;
}

export type SpotifyPlaylist = {
  id: string;
  name: string;
  description: string | null;
  images: { url: string; width: number | null; height: number | null }[];
  tracks: { total: number };
  owner: { display_name: string };
  external_urls: { spotify: string };
};

export type SpotifyPagedPlaylists = {
  items: SpotifyPlaylist[];
  total: number;
  next: string | null;
};

export function getMyPlaylists(limit = 50) {
  return spotifyFetch<SpotifyPagedPlaylists>(`/me/playlists?limit=${limit}`);
}

export type SpotifyProfile = {
  id: string;
  display_name: string | null;
  email?: string;
  images: { url: string }[];
};

export function getMyProfile() {
  return spotifyFetch<SpotifyProfile>('/me');
}
