/* The sponsor offer in words and as structured data. /sponsor prints these
   texts, /llms.txt repeats them, so the two cannot disagree. The price always
   comes from sponsorPriceCents, the availability from the board. */
import { sponsorPriceCents, usd } from './sponsors.js';

const SITE = 'https://canivibecodeit.com';
export const SPONSOR_URL = `${SITE}/sponsor`;

const price = () => usd(sponsorPriceCents());

export const offerDescription = () =>
  `Sponsor slots in front of builders choosing their AI-era stack. ${price()} a month, cancel any time. Sponsorship never touches a verdict.`;

export const RENEWS = 'Renews monthly until you cancel. The price you start at never rises while you stay subscribed.';

export const STEPS = [
  {
    head: 'pick a slot and subscribe',
    body: 'one click to Stripe. no call, no contract.',
  },
  {
    head: 'tell us who you are',
    body: 'name, one line and your link, straight after payment. takes a minute.',
  },
  {
    head: 'we approve it, then it runs',
    body: "your first month counts from approval. rejected? full refund, same day. once it's live, the month isn't refundable.",
  },
];

export const terms = () => [
  `Each of the ten slots is a monthly subscription at ${price()}.`,
  'It renews each month until you cancel, which you can do any time from your stats page or by email;'
    + " the card stays up until the end of the month you've paid for.",
  "Once your card is live, the month you've paid for isn't refundable: cancelling stops the next bill"
    + ' and the card runs to the end of that month.',
  "If we ever refund a live placement as an exception, payment processing fees aren't returned.",
  'If a renewal payment fails, the card stays up for a week while the payment is retried, then comes down.',
  'The price you start at never rises while you stay subscribed.',
  "Sponsorship never touches a verdict, a ranking, or a prompt: not yours, not your competitor's,"
    + ' and the answer to "can I vibecode it" stays whatever it was.',
  "Every placement is approved by hand, so anything we won't run gets a full refund, usually the same day.",
].join(' ');

const AVAILABILITY = {
  open: 'https://schema.org/InStock',
  reserved: 'https://schema.org/OutOfStock',
  live: 'https://schema.org/SoldOut',
};

/* A Service, not a Product: a card on this site for a month is advertising,
   there is nothing to ship or send back. Google's product results are for a
   page about one product and ask for shipping and returns; Service has no
   result type there, so there is nothing it could report as missing. */
export function offerLd(board) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'Sponsor slot on canivibecodeit.com',
    serviceType: 'Online advertising',
    description: offerDescription(),
    url: SPONSOR_URL,
    provider: { '@type': 'Organization', name: 'Can I Vibecode It?', url: SITE },
    offers: board.slots.map((slot) => {
      const amount = slot.priceCents / 100;
      return {
        '@type': 'Offer',
        name: `Slot ${slot.id}, ${slot.side} rail, one month`,
        url: `${SPONSOR_URL}#slot-${slot.id}`,
        price: amount,
        priceCurrency: 'USD',
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: amount,
          priceCurrency: 'USD',
          unitText: 'month',
          referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' },
        },
        availability: AVAILABILITY[slot.state],
      };
    }),
  };
}
