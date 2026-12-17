import IsolatedText from '@/components/IsolatedText';
import type { Deal, Lang } from '@/types';
import { recordedPrice } from '@/lib/cardFacts';

export default function OfferFacts({ deal, lang }: { deal: Deal; lang: Lang }) {
  const isAr = lang === 'ar';
  const price = recordedPrice(deal.pricing, lang);

  return (
    <ul className="offer-facts grid grid-cols-1 gap-1.5 text-xs text-ink-secondary sm:grid-cols-2">
      <li className="flex min-w-0 items-center gap-1.5 rounded-md border border-line-subtle bg-surface-card-inner px-2.5 py-1.5 tabular-nums">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-stone-500" aria-hidden="true" />
        <bdi className="min-w-0 truncate [overflow-wrap:anywhere]">
          <IsolatedText text={`${isAr ? 'السعر' : 'Price'}: ${price}`} />
        </bdi>
      </li>
    </ul>
  );
}
