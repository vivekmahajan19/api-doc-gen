import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { ApiDoc } from './schema.js';

const SYSTEM = `You document Express routes.
Path parameters come from :name in the route.
Reply in JSON.`;

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use(express.static('public'));
app.use('/generate', rateLimit({ windowMs: 60_000, limit: 5 }));

app.post('/generate', async (req, res) => {
  const code: string = req.body?.code ?? '';
  if (!code.trim()) {
    return res.status(400).json({ error: 'code is required' });
  }
  if (code.length > 5000) {
    return res.status(400).json({ error: 'code must be under 5000 characters' });
  }

  let lastStatus = 502;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL!,
        contents: code,
        config: {
          systemInstruction: SYSTEM,
          responseMimeType: 'application/json',
          responseJsonSchema: z.toJSONSchema(ApiDoc),
          temperature: 0,
        },
      });
      const doc = ApiDoc.parse(JSON.parse(result.text ?? ''));
      return res.json(doc);
    } catch (err: any) {
      lastStatus = err?.status ?? 502;
      console.error(`Attempt ${attempt} failed with status`, lastStatus);

      if (lastStatus === 429) {
        return res.status(429).json({ error: 'Free quota reached. Please try again later.' });
      }
      if (lastStatus === 503 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 3000 * attempt)); // wait 3s, then 6s
      }
    }
  }

  if (lastStatus === 503) {
    return res.status(503).json({ error: 'The AI model is busy right now. Please try again in a minute.' });
  }
  res.status(502).json({ error: 'Could not generate valid docs' });
});

if (!process.env.VERCEL) {
  app.listen(process.env.PORT || 3000, () => console.log('Running on http://localhost:3000'));
}

app.post('/generate/stream', async (req, res) => {
  const code: string = req.body?.code ?? '';
  if (!code.trim()) {
    return res.status(400).json({ error: 'code is required' });
  }
  if (code.length > 5000) {
    return res.status(400).json({ error: 'code must be under 5000 characters' });
  }

  // From here on we send one small JSON message per line
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  res.flushHeaders();
  const send = (msg: unknown) => res.write(JSON.stringify(msg) + '\n');

  for (let attempt = 1; attempt <= 3; attempt++) {
    let full = '';
    try {
      const stream = await ai.models.generateContentStream({
        model: process.env.GEMINI_MODEL!,
        contents: code,
        config: {
          systemInstruction: SYSTEM,
          responseMimeType: 'application/json',
          responseJsonSchema: z.toJSONSchema(ApiDoc),
          temperature: 0,
        },
      });

      for await (const chunk of stream) {
        const text = chunk.text ?? '';
        full += text;
        send({ type: 'chunk', text });
      }

      const doc = ApiDoc.parse(JSON.parse(full));
      send({ type: 'done', doc });
      return res.end();
    } catch (err: any) {
      const status = err?.status ?? 502;
      console.error(`Stream attempt ${attempt} failed with status`, status);

      if (status === 429) {
        send({ type: 'error', error: 'Free quota reached. Please try again later.' });
        return res.end();
      }
      if (attempt < 3) {
        send({ type: 'reset' }); // tells the page to clear the partial text
        if (status === 503) {
          await new Promise((r) => setTimeout(r, 3000 * attempt));
        }
      }
    }
  }

  send({ type: 'error', error: 'Could not generate valid docs. Please try again in a minute.' });
  res.end();
});

export default app;