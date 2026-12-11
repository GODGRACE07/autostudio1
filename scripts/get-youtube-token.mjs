// Run ONCE on your own computer to get a YouTube refresh token.
//   YT_CLIENT_ID=... YT_CLIENT_SECRET=... node scripts/get-youtube-token.mjs
// Create the OAuth client in Google Cloud Console as type "Desktop app".
import http from 'node:http';

const { YT_CLIENT_ID: id, YT_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) { console.error('Set YT_CLIENT_ID and YT_CLIENT_SECRET first.'); process.exit(1); }
const port = 53682, redirect = `http://127.0.0.1:${port}/callback`;
const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: id, redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent',
  scope: 'https://www.googleapis.com/auth/youtube',
});
console.log('\nOpen this link in your browser and approve access:\n\n' + url + '\n');

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, redirect);
  if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
  const code = u.searchParams.get('code');
  if (!code) { res.end('No code received.'); return; }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
  });
  const j = await r.json();
  res.end(j.refresh_token ? 'Done. Return to your terminal.' : 'No refresh token returned. See terminal.');
  if (j.refresh_token) console.log('\nYT_REFRESH_TOKEN =', j.refresh_token, '\n\nStore it as a secret. Never commit it.\n');
  else console.error('Response:', j);
  server.close();
});
server.listen(port, '127.0.0.1');
