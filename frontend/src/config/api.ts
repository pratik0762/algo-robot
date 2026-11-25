/**
 * Dynamic API Base resolution matching browser origin.
 * In browser, returns empty string to leverage Next.js rewrite proxy smoothly with zero CORS or IPv6 localhost issues.
 */

export const getApiBase = (): string => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== 'undefined') {
    // In browser client-side, relative path leverages Next.js rewrites to proxy to backend
    return '';
  }
  return 'http://127.0.0.1:8000';
};

export const getWsBase = (): string => {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname || 'localhost';
    return `ws://${hostname}:8000`;
  }
  return 'ws://127.0.0.1:8000';
};

