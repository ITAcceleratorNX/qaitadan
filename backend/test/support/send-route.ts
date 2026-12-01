import request, { type Test as SupertestRequest } from 'supertest';
import type { TestApp } from './app';
import { API } from './http';
import type { Route } from './routes';
const ANY_ID = '00000000-0000-4000-8000-000000000000';

export function sendRoute(t: TestApp, route: Route): SupertestRequest {
  const path = `${API}${route.path.replace(/:\w+/g, ANY_ID)}`;
  const agent = request(t.server);
  switch (route.method) {
    case 'GET':
      return agent.get(path);
    case 'POST':
      return agent.post(path);
    case 'PUT':
      return agent.put(path);
    case 'PATCH':
      return agent.patch(path);
    case 'DELETE':
      return agent.delete(path);
    default:
      throw new Error(`Unsupported method ${route.method}`);
  }
}
