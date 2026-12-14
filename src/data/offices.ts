// Happy Roof's offices. The footer, the contact page, the /about county count,
// and the structured data on /, /about and /contact read from here.
//
// Also update by hand when an address changes (they can't import this file):
//   - public/chat.js (location + contact answers, and the zip check)
//   - src/data/llms.txt (served as /llms.txt)
//   - the FAQ answer "What areas does Happy Roof serve?" on /faq
// The Oldsmar address is also written into the LocalBusiness JSON-LD on most
// city and service pages; those describe the Tampa Bay office.

export interface Office {
  name: string;
  street: string;
  city: string;
  region: string;
  postalCode: string;
  counties: string[];
  mapsUrl?: string; // left out for an office customers shouldn't drive to
  note?: string;    // shown under the office on /contact
}

// With a Place ID the link opens the Google listing itself, not just a pin.
const mapsUrl = (address: string, placeId?: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` +
  (placeId ? `&query_place_id=${placeId}` : '');

export const TAMPA_BAY_OFFICE: Office = {
  name: 'Tampa Bay',
  street: '141 Stevens Ave #12',
  city: 'Oldsmar',
  region: 'FL',
  postalCode: '34677',
  counties: ['Hillsborough', 'Pinellas', 'Pasco'],
  mapsUrl: mapsUrl('141 Stevens Ave, Oldsmar, FL 34677', 'ChIJDeNr86jtwogRkhTNT5PR1Qo'), // same Place ID as api/cron-reviews.js
};

export const PENSACOLA_OFFICE: Office = {
  name: 'Pensacola',
  street: '14 W Jordan St, Suite 260G',
  city: 'Pensacola',
  region: 'FL',
  postalCode: '32501',
  counties: ['Escambia', 'Santa Rosa', 'Okaloosa'],
  // Not regularly staffed yet (Josh, 2026-12-03), so no Maps link and no
  // invitation to visit. Keep the note low-key (Josh, 2026-12-04: don't make
  // it obvious). Once it is staffed and has its own Business Profile, add
  // mapsUrl with that listing's Place ID and drop the note.
  note: 'By appointment.',
};

export const OFFICES: Office[] = [TAMPA_BAY_OFFICE, PENSACOLA_OFFICE];

// Visible text only: no-break spaces keep "Suite 260G" and "FL 32501" on one line.
export const fullAddress = (o: Office) =>
  `${o.street.replace('Suite ', 'Suite\u00a0')}, ${o.city}, ${o.region}\u00a0${o.postalCode}`;

// The Happy Roof LLC business node carries this @id on /, /about and /contact.
const BUSINESS_ID = 'https://happyroof.com/#business';

// The Pensacola office as its own LocalBusiness, a location of Happy Roof LLC.
// Only add it to a page whose structured data has the BUSINESS_ID node.
// Pass { inGraph: true } inside an @graph, which already carries @context.
export function pensacolaOfficeSchema({ inGraph = false } = {}) {
  const o = PENSACOLA_OFFICE;
  return {
    ...(inGraph ? {} : { '@context': 'https://schema.org' }),
    '@type': ['LocalBusiness', 'RoofingContractor'],
    '@id': 'https://happyroof.com/#pensacola',
    name: 'Happy Roof LLC',
    alternateName: 'Happy Roof Pensacola',
    url: 'https://happyroof.com/pensacola-roofing',
    telephone: '+1-813-595-7663',
    email: 'info@happyroof.com',
    description:
      "Happy Roof's Pensacola office, serving the Pensacola area with roof replacement, roof repair, storm damage repair, and free roof inspections. FL License #CCC1337380.",
    image: 'https://www.happyroof.com/Brand%20Assets/Happy%20Roof%20Logo.png',
    logo: 'https://www.happyroof.com/Brand%20Assets/Happy%20Roof%20Logo.png',
    address: {
      '@type': 'PostalAddress',
      streetAddress: o.street,
      addressLocality: o.city,
      addressRegion: o.region,
      postalCode: o.postalCode,
      addressCountry: 'US',
    },
    priceRange: '$$',
    areaServed: [
      { '@type': 'City', name: 'Pensacola' },
      ...o.counties.map((c) => ({ '@type': 'AdministrativeArea', name: `${c} County` })),
    ],
    parentOrganization: { '@id': BUSINESS_ID },
    hasCredential: 'Florida Roofing Contractor License #CCC1337380',
  };
}
