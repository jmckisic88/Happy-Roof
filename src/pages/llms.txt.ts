/* Serves /llms.txt (the plain-text summary AI assistants read) from
   src/data/llms.txt, filling in the live Google rating and review count at
   build time so it always matches the rest of the site. Edit the text there. */
import template from '../data/llms.txt?raw';
import { getGoogleReviews } from '../data/google-reviews';

export async function GET() {
  for (const key of ['{{GOOGLE_RATING}}', '{{GOOGLE_REVIEW_COUNT}}']) {
    if (!template.includes(key)) throw new Error(`src/data/llms.txt is missing ${key}`);
  }
  const { ratingText, reviewCount } = await getGoogleReviews();
  const body = template
    .replaceAll('{{GOOGLE_RATING}}', ratingText)
    .replaceAll('{{GOOGLE_REVIEW_COUNT}}', String(reviewCount));
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
