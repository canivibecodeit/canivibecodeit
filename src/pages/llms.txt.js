import { llmsText } from '../lib/llms.js';
import { getBoard } from '../lib/sponsors.js';

export async function GET() {
  return new Response(llmsText(await getBoard()), {
    // Names the open slots, so no cache may serve an old copy unasked.
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}
