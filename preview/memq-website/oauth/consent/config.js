// Public project configuration. Never put service-role keys here.
// On since 2026-12-03, when the production OAuth server was turned on with the
// MCP broker as its only app. Set to false to take connections down from here.
export const CONSENT_ENABLED = true;
// Apple sign-in on the web needs an OAuth secret in Supabase (Apple provider,
// Services ID com.river.memq.service). Until one is saved it is refused, so the
// button stays hidden.
export const APPLE_WEB_ENABLED = false;
export const SUPABASE_URL = 'https://sbwkwfqjpbwmacmrprwn.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNid2t3ZnFqcGJ3bWFjbXJwcnduIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ5OTYyNTQsImV4cCI6MjA4MDU3MjI1NH0.qfYwvgx0lphtX7_QDIOcgcbHRUtfM12UMNy0MmQr-mw';
