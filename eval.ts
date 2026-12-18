import { readFileSync } from 'node:fs';

const cases = JSON.parse(readFileSync('cases.json', 'utf8'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let passed = 0;

for (const [i, c] of cases.entries()) {
  const res = await fetch('http://localhost:3000/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: c.code }),
  });
  const doc: any = await res.json();

  const gotParams = (doc.params ?? []).map((p: any) => p.name).sort().join(',');
  const wantParams = [...c.params].sort().join(',');
  const ok = doc.method === c.method && doc.path === c.path && gotParams === wantParams;

  if (ok) passed++;
  console.log(`\nCase ${i + 1}: ${ok ? 'PASS' : 'FAIL'}`);
  console.log('  method:', doc.method, '| path:', doc.path);
  console.log('  params:', gotParams || '(none)');
  console.log('  status codes (check by eye):',
    (doc.responses ?? []).map((r: any) => r.status).join(', ') || '(none)');
  if (doc.error) console.log('  error:', doc.error);

  await sleep(13000); // the server allows 5 requests per minute
}

console.log(`\n${passed} of ${cases.length} passed`);