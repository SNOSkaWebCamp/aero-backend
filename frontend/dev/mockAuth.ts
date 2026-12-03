import { randomUUID, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';
import type { RegistrationRole } from '../src/api/types';

const hashPassword = promisify<string, string, number, Buffer>(scrypt);

function profile(name: string, email: string, role: RegistrationRole) {
  return {
    id: randomUUID(), name, email,
    role: { role_id: role === 'owner' ? 2 : 1, role_name: role },
    created_at: new Date().toISOString(),
  };
}

// Vite development middleware. All demo accounts expire when the server stops.
export function mockAuth(): Plugin {
  const accounts = new Map<string, { user: ReturnType<typeof profile>; hash: Buffer }>();
  const tokens = new Map<string, string>();

  return {
    name: 'aero-mock-auth',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/auth', async (req, res) => {
        function reply(status: number, body: unknown) {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(body));
        }

        if (req.method === 'GET' && req.url === '/me') {
          const bearer = req.headers.authorization?.match(/^Bearer (.+)$/i);
          const account = bearer && accounts.get(tokens.get(bearer[1]) ?? '');
          return account ? reply(200, account.user) : reply(401, {});
        }
        if (req.method !== 'POST' || (req.url !== '/register' && req.url !== '/login')) {
          return reply(404, {});
        }

        req.setEncoding('utf8');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 16384) return reply(413, {});
        }
        let input;
        try { input = JSON.parse(body); } catch { return reply(400, {}); }
        if (!input || typeof input.email !== 'string' || typeof input.password !== 'string') {
          return reply(422, {});
        }
        const email = input.email.trim().toLowerCase();
        if (req.url === '/register') {
          const { name, role } = input;
          if (typeof name !== 'string' || !name.trim() || (role !== 'owner' && role !== 'renter')) {
            return reply(422, {});
          }
          const user = profile(name, email, role);
          const hash = await hashPassword(input.password, user.id, 32);
          if (accounts.has(email)) return reply(409, {});
          accounts.set(email, { user, hash });
          return reply(201, user);
        }

        const account = accounts.get(email);
        if (!account || !account.hash.equals(await hashPassword(input.password, account.user.id, 32))) {
          return reply(401, {});
        }
        const token = randomUUID();
        tokens.set(token, email);
        reply(200, { access_token: token, token_type: 'bearer' });
      });
    },
  };
}
