import { z } from 'zod';

export const ApiDoc = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: z.string(),
  summary: z.string(),
  params: z.array(z.object({
    name: z.string(),
    in: z.enum(['path', 'query', 'body', 'header']),
    type: z.string(),
    required: z.boolean(),
  })),
  responses: z.array(z.object({
    status: z.number(),
    description: z.string(),
  })),
});