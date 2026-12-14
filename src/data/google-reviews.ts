/* Google review data for the whole site, fetched once per build.

   api/cron-reviews.js copies the Google Business Profile rating, total review
   count and the (up to 5) reviews Google's API returns into Vercel Blob every
   day at 11:00 UTC, and api/reviews.js serves that copy. Every page that shows
   or marks up a review count or rating reads it from here, so the number is
   never typed by hand. (Hand-typed counts drifted: /reviews and 8 other pages
   said 6 and llms.txt said 5 while Google showed 31.)

   Values refresh on every deploy. /reviews also refreshes its count and cards
   in the browser from /api/reviews, so visitors see the latest between deploys.

   FALLBACK is used only when the build cannot reach the API. */

export interface GoogleReview {
  author: string;
  rating: number;
  text: string;
  date: string;
  photoUri?: string | null;
  googleMapsUri?: string | null;
}

export interface GoogleReviews {
  /** Google's average rating, e.g. 5 or 4.9 */
  rating: number;
  /** The rating with one decimal, e.g. "5.0" */
  ratingText: string;
  /** Google's total review count for the profile */
  reviewCount: number;
  /** Up to 5 reviews, in the order Google returns them */
  reviews: GoogleReview[];
}

const API_URL = 'https://www.happyroof.com/api/reviews';

/* Last known values (Google, 2026-12-14). Only used if the API is unreachable at build. */
const FALLBACK: { rating: number; reviewCount: number; reviews: GoogleReview[] } = {
  rating: 5,
  reviewCount: 31,
  reviews: [
    { author: 'Charlie Gaither', rating: 5, text: 'Awesome company..easy to work with, fast response and quality work...highly recommend', date: '2026-06-05T01:47:16Z', photoUri: null },
    { author: 'Phil Joseph',     rating: 5, text: 'Great experience all around. The team went above and beyond to cover every detail. Highly recommend.', date: '2026-06-04T20:03:29Z', photoUri: null },
    { author: 'Chase Hild',      rating: 5, text: '⭐⭐⭐⭐⭐ 5/5 — I Would Let these men Roof My Soul, best people , best quality', date: '2026-06-01T12:48:03Z', photoUri: null },
    { author: 'Cesar',           rating: 5, text: 'Had a great experience with Happy roof. Had a very fair quote and gutter installed within a day. Glad with my choice!', date: '2026-05-29T21:25:44Z', photoUri: null },
    { author: 'Eileen zoe',      rating: 5, text: 'I cannot recommend Happy Roof more emphatically or with more confidence. They are efficient, honest, transparent and professional. I was kept in the loop every step of the way from beginning to end, including progression pictures and updates. Their attention to detail is incredible and impressed even someone as picky as myself.', date: '2026-05-15T19:56:17Z', photoUri: null },
  ],
};

let cached: Promise<GoogleReviews> | undefined;

/** Google rating, review count and reviews. Fetched once per build, shared by every page. */
export function getGoogleReviews(): Promise<GoogleReviews> {
  return (cached ??= load());
}

async function load(): Promise<GoogleReviews> {
  try {
    const res = await fetch(API_URL, {
      headers: { Origin: 'https://www.happyroof.com' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rating = Number(data?.rating);
    const reviewCount = Number(data?.reviewCount);
    if (!(rating >= 1 && rating <= 5)) throw new Error(`bad rating ${data?.rating}`);
    if (!Number.isInteger(reviewCount) || reviewCount < 1) throw new Error(`bad reviewCount ${data?.reviewCount}`);
    if (!Array.isArray(data?.reviews) || data.reviews.length === 0) throw new Error('no reviews');
    const reviews: GoogleReview[] = data.reviews.map((r: any) => ({
      author: String(r?.author || 'Google user'),
      rating: Number(r?.rating) || 5,
      text: String(r?.text || ''),
      date: String(r?.date || ''),
      photoUri: r?.photoUri || null,
      googleMapsUri: r?.googleMapsUri || null,
    }));
    return { rating, ratingText: rating.toFixed(1), reviewCount, reviews };
  } catch (e) {
    console.warn(`[google-reviews] API unavailable at build, using fallback: ${e instanceof Error ? e.message : e}`);
    return { ...FALLBACK, ratingText: FALLBACK.rating.toFixed(1) };
  }
}
