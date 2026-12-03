import { randomUUID, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';
import { isUuid, type RegistrationRole } from '../src/api/types';

const hashPassword = promisify<string, string, number, Buffer>(scrypt);
const sessionCookie = 'aero_session';

function profile(name: string, email: string, role: RegistrationRole) {
  return {
    id: randomUUID(), name, email,
    role: { role_id: role === 'owner' ? 2 : 1, role_name: role },
    created_at: new Date().toISOString(),
  };
}

interface Account {
  user: ReturnType<typeof profile>;
  hash: Buffer;
}

// Vite development middleware. The initial verification code is 123456.
export function mockAuth(clock = Date.now): Plugin {
  const accounts = new Map<string, Account>();
  const tokens = new Map<string, string>();
  const sendLimits = new Map<string, { started: number; count: number }>();
  const challenges = new Map<string, { account: Account; registration: boolean; code: string; created: number; sent: number; attempts: number }>();

  return {
    name: 'aero-mock-auth',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/auth', async (req, res) => {
        function reply(status: number, body: unknown) {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(body));
        }

        function issue(challengeId: string, email: string, resend = false) {
          const now = clock();
          const keys = [`email:${email}`, `ip:${req.socket.remoteAddress}`];
          const windows = keys.map(key => {
            const previous = sendLimits.get(key);
            return previous && previous.started + 900_000 > now ? previous : { started: now, count: 0 };
          });
          if (windows[0].count >= 5 || windows[1].count >= 30) {
            if (!resend) challenges.delete(challengeId);
            return reply(429, {});
          }
          keys.forEach((key, index) => {
            windows[index].count++;
            sendLimits.set(key, windows[index]);
          });
          const challenge = challenges.get(challengeId)!;
          challenge.sent = now;
          if (resend) challenge.code = challenge.code === '123456' ? '654321' : '123456';
          return reply(202, {
            challenge_id: challengeId, email,
            expires_at: new Date(now + 300_000).toISOString(),
            resend_at: new Date(now + 60_000).toISOString(),
          });
        }

        const token = req.headers.cookie?.match(/(?:^|;\s*)aero_session=([^;]+)/)?.[1];
        if (req.method === 'GET' && req.url === '/me') {
          const account = token && accounts.get(tokens.get(token) ?? '');
          return account ? reply(200, account.user) : reply(401, {});
        }
        if (req.method !== 'POST') return reply(404, {});

        if ((req.url === '/verify' || req.url === '/logout') && req.headers['x-aero-request'] !== '1') {
          return reply(403, {});
        }
        if (req.url === '/logout') {
          if (token) tokens.delete(token);
          res.writeHead(204, { 'Set-Cookie': sessionCookie + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
          return res.end();
        }

        req.setEncoding('utf8');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 16384) return reply(413, {});
        }
        let input;
        try { input = JSON.parse(body); } catch { return reply(400, {}); }
        if (!input || typeof input !== 'object') return reply(422, {});

        if (req.url === '/verify' || req.url === '/resend') {
          if (!isUuid(input.challenge_id)) return reply(422, {});
          const challenge = challenges.get(input.challenge_id);
          if (!challenge || clock() >= challenge.created + 1_800_000) return reply(410, {});
          if (!challenge.attempts) return reply(429, {});
          const { account, registration } = challenge;
          const { email } = account.user;
          if (req.url === '/resend') {
            if (clock() < challenge.sent + 60_000) return reply(429, {});
            return issue(input.challenge_id, email, true);
          }
          if (typeof input.code !== 'string' || !/^\d{6}$/.test(input.code)) return reply(422, {});
          if (clock() >= challenge.sent + 300_000) return reply(410, {});
          if (input.code !== challenge.code) {
            challenge.attempts--;
            return reply(challenge.attempts ? 400 : 429, {});
          }
          if (registration && accounts.has(email)) return reply(409, {});
          if (registration) accounts.set(email, account);
          challenges.delete(input.challenge_id);
          const confirmed = randomUUID();
          tokens.set(confirmed, email);
          res.writeHead(204, { 'Set-Cookie': sessionCookie + '=' + confirmed + '; Path=/; HttpOnly; SameSite=Lax' });
          return res.end();
        }

        if (typeof input.email !== 'string' || typeof input.password !== 'string') {
          return reply(422, {});
        }
        const email = input.email.trim().toLowerCase();
        const challengeId = randomUUID();
        if (req.url === '/register') {
          const { name, role } = input;
          if (typeof name !== 'string' || !name.trim() || (role !== 'owner' && role !== 'renter')) {
            return reply(422, {});
          }
          if (accounts.has(email)) return reply(409, {});
          const user = profile(name, email, role);
          const hash = await hashPassword(input.password, user.id, 32);
          challenges.set(challengeId, { account: { user, hash }, registration: true, code: '123456', attempts: 5, created: clock(), sent: 0 });
        } else if (req.url === '/login') {
          const account = accounts.get(email);
          if (!account || !account.hash.equals(await hashPassword(input.password, account.user.id, 32))) {
            return reply(401, {});
          }
          challenges.set(challengeId, { account, registration: false, code: '123456', attempts: 5, created: clock(), sent: 0 });
        } else {
          return reply(404, {});
        }
        return issue(challengeId, email);
      });
    },
  };
}
