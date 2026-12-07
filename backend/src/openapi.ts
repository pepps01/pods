/**
 * Writes docs/openapi.json from the running code: every route Nest knows about, with its
 * auth rule and the zod contract schemas its pipes validate (body, query). Run with
 * `pnpm --filter @pods/api openapi`. Nothing connects to a database or broker.
 */
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

process.env.JWT_SECRET ??= 'openapi-generation-only-secret-000000';
process.env.DATABASE_URL ??= 'postgres://openapi@localhost/openapi';
process.env.REDIS_URL ??= 'redis://localhost';
process.env.RABBITMQ_URL ??= 'amqp://localhost';

const METHODS = ['get', 'post', 'put', 'delete', 'patch', 'all', 'options', 'head'] as const;
const ARG = { BODY: 3, QUERY: 4, PARAM: 5 } as const;

type Ctor = abstract new (...args: never[]) => unknown;
type Pipe = { schema?: z.ZodType };

function collect(mod: unknown, seen = new Set<unknown>(), out: Ctor[] = []): Ctor[] {
  const m = (mod as { module?: unknown })?.module ?? mod;
  if (!m || seen.has(m)) return out;
  seen.add(m);
  out.push(...((Reflect.getMetadata('controllers', m as object) as Ctor[] | undefined) ?? []));
  for (const i of (Reflect.getMetadata('imports', m as object) as unknown[] | undefined) ?? []) collect(i, seen, out);
  return out;
}

const join = (...parts: string[]) => `/${parts.map((p) => p.replace(/^\/|\/$/g, '')).filter(Boolean).join('/')}`;
const toOpenApiPath = (p: string) => p.replace(/:(\w+)/g, '{$1}');
const jsonSchema = (s: z.ZodType) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;

async function main() {
  const { AppModule } = await import('./app.module');
  const paths: Record<string, Record<string, unknown>> = {};

  for (const ctrl of collect(AppModule)) {
    const base = String(Reflect.getMetadata('path', ctrl) ?? '');
    const classRoles = Reflect.getMetadata('pods:roles', ctrl) as string[] | undefined;
    const proto = (ctrl as unknown as { prototype: Record<string, unknown> }).prototype;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (name === 'constructor' || typeof handler !== 'function') continue;
      const sub = Reflect.getMetadata('path', handler) as string | undefined;
      const verb = Reflect.getMetadata('method', handler) as number | undefined;
      if (sub === undefined || verb === undefined) continue;

      const path = toOpenApiPath(join('api/v1', base, sub));
      const roles = (Reflect.getMetadata('pods:roles', handler) as string[] | undefined) ?? classRoles;
      const optional = Reflect.getMetadata('pods:auth-optional', handler) ?? Reflect.getMetadata('pods:auth-optional', ctrl);
      const code = (Reflect.getMetadata('__httpCode__', handler) as number | undefined) ?? (verb === 1 ? 201 : 200);
      const args = (Reflect.getMetadata('__routeArguments__', ctrl, name) ?? {}) as Record<string, { data?: string; pipes?: Pipe[] }>;

      const op: Record<string, unknown> = {
        operationId: `${ctrl.name.replace(/Controller$/, '')}.${name}`,
        tags: [ctrl.name.replace(/Controller$/, '')],
        responses: { [code]: { description: code === 204 ? 'No content' : 'OK' }, default: { $ref: '#/components/responses/Error' } },
      };
      if (roles !== undefined) {
        op.security = [{ bearer: [] }, { cookie: [] }];
        if (roles.length) op.description = `Roles: ${roles.join(', ')}`;
      } else if (optional) {
        op.security = [{}, { bearer: [] }, { cookie: [] }];
      }
      const params: unknown[] = [];
      for (const [key, arg] of Object.entries(args)) {
        const type = Number(key.split(':')[0]);
        const schema = arg.pipes?.find((p) => p.schema)?.schema;
        if (type === ARG.BODY && schema) {
          op.requestBody = { required: true, content: { 'application/json': { schema: jsonSchema(schema) } } };
        } else if (type === ARG.QUERY && schema) {
          const js = jsonSchema(schema) as { properties?: Record<string, unknown>; required?: string[] };
          for (const [q, s] of Object.entries(js.properties ?? {})) params.push({ in: 'query', name: q, required: js.required?.includes(q) ?? false, schema: s });
        } else if (type === ARG.PARAM && arg.data) {
          params.push({ in: 'path', name: arg.data, required: true, schema: { type: 'string' } });
        }
      }
      for (const m of path.matchAll(/\{(\w+)\}/g)) {
        if (!params.some((p) => (p as { in: string; name: string }).in === 'path' && (p as { name: string }).name === m[1])) {
          params.push({ in: 'path', name: m[1], required: true, schema: { type: 'string' } });
        }
      }
      if (params.length) op.parameters = params;
      (paths[path] ??= {})[METHODS[verb] ?? 'get'] = op;
    }
  }

  const contracts = await import('@pods/contracts');
  const schemas: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(contracts)) {
    if (value instanceof z.ZodType && /^[A-Z]/.test(name)) {
      try {
        schemas[name] = z.toJSONSchema(value, { io: 'output', unrepresentable: 'any' });
      } catch {
        /* transforms that JSON Schema cannot describe */
      }
    }
  }

  const doc = {
    openapi: '3.1.0',
    info: { title: 'Pods API', version: process.env.APP_VERSION ?? 'dev', description: 'Generated from the NestJS routes and the zod contracts in packages/contracts.' },
    servers: [{ url: 'http://localhost:4000' }],
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
    components: {
      securitySchemes: {
        bearer: { type: 'http', scheme: 'bearer', description: 'Mobile: access token from /auth/login (send X-Pods-Client: mobile).' },
        cookie: { type: 'apiKey', in: 'cookie', name: 'pods_at', description: 'Web: httpOnly cookie set by /auth/login.' },
      },
      responses: { Error: { description: 'Error', content: { 'application/json': { schema: schemas.ErrorBody ?? {} } } } },
      schemas,
    },
  };
  const out = resolve(__dirname, '../../docs/openapi.json');
  writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(`openapi: ${Object.keys(paths).length} paths → ${out}`);
  process.exit(0);
}

void main();
