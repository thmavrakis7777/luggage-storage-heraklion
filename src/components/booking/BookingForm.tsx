'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import {
  CalendarDaysIcon,
  ClockIcon,
  UserIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';
import {
  calculatePrice,
  computeStorageDays,
  formatCents,
  formatEuros,
  LUGGAGE_SIZES,
  onlinePricePerDayCents,
  type LuggageQuantities,
} from '@/lib/pricing';
import {
  currentSlotInHeraklion,
  timeOptionsFor,
  todayInHeraklion,
} from '@/lib/hours';
import { CALLING_CODES, type countryOptions } from '@/lib/countries';
import { NAME_PATTERN } from '@/lib/name';
import { trackBookingStarted, trackBookingCompleted } from '@/lib/analytics';
import type { Locale } from '@/i18n/config';
import { isSourceLocale } from '@/content/journal/types';

const inputClass =
  'w-full h-14.5 pl-12 pr-4 py-4 bg-paper-50 border border-ink-200 focus:border-ink-500 focus:outline-none transition-colors text-ink-900 placeholder:text-ink-400';

const EMPTY_ITEMS: LuggageQuantities = { backpack: 0, cabin: 0, large: 0 };

// "Today" has to come from the visitor's browser, not the build: this page is
// pre-rendered, and a date baked in at build time left past days selectable
// until the next deploy. The server render uses '' (no limit) so hydration
// matches, then React re-renders with the real date straight away.
const subscribeToNothing = () => () => {};
const noDateOnServer = () => '';

/** /api/book validation codes → the customer-facing error to show. The
 * code is more specific than the field, so it wins when both are known. */
const ISSUE_MESSAGE_KEYS: Record<string, string> = {
  date_in_past: 'dateInPast',
  time_in_past: 'timePassed',
  pickup_before_dropoff_date: 'pickupBeforeDropoffDate',
  pickup_before_dropoff_time: 'pickupBeforeDropoffTime',
  no_items: 'noItems',
  too_many_items: 'tooManyBags',
};
const ISSUE_FIELD_KEYS: Record<string, string> = {
  customerName: 'name',
  customerPhone: 'phone',
  dropoffDate: 'dropoffDate',
  pickupDate: 'pickupDate',
  dropoffTime: 'dropoffTime',
  pickupTime: 'pickupTime',
  items: 'tooManyBags',
};

interface ServerIssue {
  path?: unknown[];
  message?: string;
}

function errorKeyFor(issues: ServerIssue[] | undefined): string {
  const issue = issues?.[0];
  const field = issue?.path?.[0];
  return (
    (issue?.message && ISSUE_MESSAGE_KEYS[issue.message]) ||
    (typeof field === 'string' && ISSUE_FIELD_KEYS[field]) ||
    'generic'
  );
}

/** The country suggested for the phone number: the browser's first language
 * that isn't English (de-AT → AT, ro → RO), else the page's own. English says
 * little about where a visitor is from, so on the English page it's left to
 * them rather than guessed wrong. */
const PAGE_COUNTRY: Partial<Record<Locale, string>> = {
  el: 'GR', de: 'DE', fr: 'FR', it: 'IT', es: 'ES', nl: 'NL',
};
function suggestedCountry(locale: Locale): string {
  for (const language of navigator.languages ?? []) {
    try {
      const { language: base, region } = new Intl.Locale(language).maximize();
      if (base !== 'en' && region && region in CALLING_CODES) return region;
    } catch {
      // Not a valid language tag — try the next one.
    }
  }
  return PAGE_COUNTRY[locale] ?? '';
}

const hasCountryCode = (phone: string) => /^\s*(\+|00)/.test(phone);

/** The number as the server will store it, undefined if it isn't valid. If the
 * check itself can't load, the server decides. */
async function checkPhone(raw: string, country: string): Promise<string | undefined> {
  try {
    const { toE164 } = await import('@/lib/phone');
    return toE164(raw, country || undefined);
  } catch {
    return hasCountryCode(raw) ? raw : `+${CALLING_CODES[country]} ${raw}`;
  }
}

interface BookingFormProps {
  countries: ReturnType<typeof countryOptions>;
}

export function BookingForm({ countries }: BookingFormProps) {
  const t = useTranslations('booking');
  const tErr = useTranslations('booking.errors');
  const locale = useLocale() as Locale;
  const router = useRouter();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [chosenCountry, setChosenCountry] = useState<string | null>(null);
  const [dropoffDate, setDropoffDate] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [dropoffTime, setDropoffTime] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [items, setItems] = useState<LuggageQuantities>(EMPTY_ITEMS);
  const [website, setWebsite] = useState(''); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = useSyncExternalStore(subscribeToNothing, todayInHeraklion, noDateOnServer);

  // Known only in the browser, like today's date above.
  const suggested = useSyncExternalStore(subscribeToNothing, () => suggestedCountry(locale), () => '');
  const country = chosenCountry ?? suggested;

  const storageDays = useMemo(
    () => (dropoffDate && pickupDate ? computeStorageDays(dropoffDate, pickupDate) : 1),
    [dropoffDate, pickupDate]
  );
  const price = useMemo(() => calculatePrice(items, storageDays), [items, storageDays]);

  // For a same-day drop-off, only slots from the current half hour onwards.
  const dropoffTimeOptions = useMemo(() => {
    if (!dropoffDate) return [];
    const options = timeOptionsFor(dropoffDate);
    if (dropoffDate !== today) return options;
    const earliest = currentSlotInHeraklion();
    return options.filter((time) => time >= earliest);
  }, [dropoffDate, today]);
  const pickupTimeOptions = useMemo(() => {
    if (!pickupDate) return [];
    const options = timeOptionsFor(pickupDate);
    return pickupDate === dropoffDate ? options.filter((time) => time > dropoffTime) : options;
  }, [pickupDate, dropoffDate, dropoffTime]);

  function setQuantity(size: keyof LuggageQuantities, delta: number) {
    setItems((prev) => ({ ...prev, [size]: Math.max(0, Math.min(50, prev[size] + delta)) }));
  }

  /** Spaces the number for reading, so a typo stands out. A country code typed
   * into the field moves to the country list. */
  async function tidyPhone() {
    if (!phone.trim() || (!country && !hasCountryCode(phone))) return;
    try {
      const { toE164, splitPhone } = await import('@/lib/phone');
      const valid = toE164(phone, country || undefined);
      if (!valid) return;
      const { country: found, rest } = splitPhone(valid);
      const known = found ?? (hasCountryCode(phone) ? undefined : country);
      if (!known || !(known in CALLING_CODES)) return;
      setPhone((current) => (current === phone ? rest : current));
      setChosenCountry(known);
    } catch {
      // Cosmetic only — submitting checks the number again.
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Mirrors the server's rules (booking-schema.ts), so a customer sees the
    // real reason here instead of a generic failure after submitting.
    const customerName = name.trim();
    if (price.totalBags < 1) return setError(tErr('noItems'));
    if (price.totalBags > 50) return setError(tErr('tooManyBags'));
    if (!dropoffDate) return setError(tErr('dropoffDate'));
    if (dropoffDate < today) return setError(tErr('dateInPast'));
    if (!pickupDate) return setError(tErr('pickupDate'));
    if (pickupDate < dropoffDate) return setError(tErr('pickupBeforeDropoffDate'));
    if (!dropoffTime) return setError(tErr('dropoffTime'));
    if (!pickupTime) return setError(tErr('pickupTime'));
    if (dropoffDate === today && dropoffTime < currentSlotInHeraklion()) {
      return setError(tErr('timePassed'));
    }
    if (pickupDate === dropoffDate && pickupTime <= dropoffTime) {
      return setError(tErr('pickupBeforeDropoffTime'));
    }
    if (!NAME_PATTERN.test(customerName)) return setError(tErr('name'));
    if (!phone.trim()) return setError(tErr('phone'));
    if (!country && !hasCountryCode(phone)) return setError(tErr('phoneCountry'));

    setSubmitting(true);
    try {
      const customerPhone = await checkPhone(phone, country);
      if (!customerPhone) {
        setError(tErr('phone'));
        return;
      }

      trackBookingStarted();

      const res = await fetch('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone,
          dropoffDate,
          pickupDate,
          dropoffTime,
          pickupTime,
          items,
          language: locale,
          website,
        }),
      });

      if (res.status === 429) {
        setError(tErr('rateLimited'));
        return;
      }
      if (!res.ok) {
        const body = res.status === 400 ? await res.json().catch(() => null) : null;
        setError(tErr(errorKeyFor(body?.issues)));
        return;
      }

      const { reference } = await res.json();
      trackBookingCompleted({ reference, valueEuros: price.finalPriceCents / 100 });
      router.push(`/book/success/${reference}`);
    } catch {
      setError(tErr('generic'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      {/* Bags and dates first, so the price is on screen before the form asks
          for a name and phone number. */}
      <div>
        <span className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
          {t('form.luggageSize')}
        </span>
        <div className="space-y-3">
          {LUGGAGE_SIZES.map((size) => (
            <div
              key={size}
              className="flex items-center justify-between gap-4 py-3 px-4 border border-ink-200"
            >
              <span className="text-sm font-medium text-ink-800">
                {t(`form.${size}`)}
                <span className="block font-normal text-ink-500">
                  {t('form.pricePerDay', { price: formatEuros(onlinePricePerDayCents(size, storageDays)) })}
                </span>
              </span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setQuantity(size, -1)}
                  aria-label={t('form.decrease', { item: t(`form.${size}`) })}
                  className="w-10 h-10 flex items-center justify-center border border-ink-200 hover:border-ink-400 transition-colors text-lg"
                >
                  −
                </button>
                <span className="w-6 text-center font-medium" aria-live="polite">
                  {items[size]}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity(size, 1)}
                  aria-label={t('form.increase', { item: t(`form.${size}`) })}
                  className="w-10 h-10 flex items-center justify-center border border-ink-200 hover:border-ink-400 transition-colors text-lg"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-6">
        <div>
          <label htmlFor="dropoffDate" className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
            {t('form.dropoffDate')}
          </label>
          <div className="relative">
            <CalendarDaysIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-400" />
            <input
              id="dropoffDate"
              type="date"
              value={dropoffDate}
              min={today}
              onChange={(e) => {
                const date = e.target.value;
                setDropoffDate(date);
                setDropoffTime('');
                setPickupTime('');
                // Most bags are collected the same day, so pick-up follows drop-off
                // until the customer chooses a later date.
                if (date && (!pickupDate || pickupDate === dropoffDate || pickupDate < date)) {
                  setPickupDate(date);
                }
              }}
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <label htmlFor="pickupDate" className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
            {t('form.pickupDate')}
          </label>
          <div className="relative">
            <CalendarDaysIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-400" />
            <input
              id="pickupDate"
              type="date"
              value={pickupDate}
              min={dropoffDate || today}
              onChange={(e) => {
                setPickupDate(e.target.value);
                setPickupTime('');
              }}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {dropoffDate && pickupDate && (
        <p className="text-sm text-ink-500">
          {t('form.duration', { days: storageDays })}
        </p>
      )}

      <div className="grid sm:grid-cols-2 gap-6">
        <div>
          <label htmlFor="dropoff" className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
            {t('form.dropoffTime')}
          </label>
          <div className="relative">
            <ClockIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-400" />
            <select
              id="dropoff"
              value={dropoffTime}
              onChange={(e) => {
                const time = e.target.value;
                setDropoffTime(time);
                // This pick-up time is no longer on offer, so ask for it again.
                if (pickupDate === dropoffDate && pickupTime <= time) setPickupTime('');
              }}
              disabled={!dropoffDate}
              className={`${inputClass} appearance-none disabled:opacity-60`}
            >
              <option value="" disabled>
                {t('form.selectTime')}
              </option>
              {dropoffTimeOptions.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="pickup" className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
            {t('form.pickupTime')}
          </label>
          <div className="relative">
            <ClockIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-400" />
            <select
              id="pickup"
              value={pickupTime}
              onChange={(e) => setPickupTime(e.target.value)}
              disabled={!pickupDate}
              className={`${inputClass} appearance-none disabled:opacity-60`}
            >
              <option value="" disabled>
                {t('form.selectTime')}
              </option>
              {pickupTimeOptions.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {dropoffDate && dropoffDate === today && dropoffTimeOptions.length === 0 && (
        <p className="text-sm text-ink-500">{t('form.noTimesToday')}</p>
      )}

      <div className="bg-paper-100 p-6 space-y-2">
        <p className="text-sm font-medium tracking-wider text-ink-500 uppercase mb-1">
          {t('summary.title')}
        </p>
        <div className="flex justify-between text-ink-500 text-sm">
          <span>{t('summary.duration')}</span>
          <span>{t('form.duration', { days: price.storageDays })}</span>
        </div>
        <div className="flex justify-between text-ink-500 text-sm">
          <span>{t('summary.bags')}</span>
          <span>{price.totalBags}</span>
        </div>
        <div className="flex justify-between text-ink-600 pt-2 border-t border-ink-200">
          <span>{t('summary.original')}</span>
          <span>{formatCents(price.originalPriceCents)}</span>
        </div>
        <div className="flex justify-between text-brand-900 font-medium">
          <span>{t('summary.discount', { percent: price.discountPercentage })}</span>
          <span>-{formatCents(price.discountAmountCents)}</span>
        </div>
        <div className="flex justify-between text-ink-900 font-semibold text-lg pt-2 border-t border-ink-200">
          <span>{t('summary.final')}</span>
          <span>{formatCents(price.finalPriceCents)}</span>
        </div>
        <p className="text-xs text-ink-400 pt-1">{t('summary.paymentNote')}</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-6">
        <div>
          <label htmlFor="name" className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
            {t('form.name')}
          </label>
          <div className="relative">
            <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-400" />
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('form.namePlaceholder')}
              autoComplete="name"
              required
              maxLength={100}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="phone" className="block text-xs font-medium tracking-wider text-ink-500 uppercase mb-2">
            {t('form.phone')}
          </label>
          <div className="flex">
            {/* Shows only the code; the list itself is by country name. */}
            <div className="relative flex-shrink-0 border border-r-0 border-ink-200 bg-paper-50 focus-within:border-ink-500">
              <span
                aria-hidden="true"
                className="flex h-full items-center gap-1.5 px-3 text-ink-900 whitespace-nowrap"
              >
                {country ? `+${CALLING_CODES[country]}` : t('form.country')}
                <ChevronDownIcon className="w-4 h-4 text-ink-400" />
              </span>
              <select
                id="phoneCountry"
                aria-label={t('form.phoneCountry')}
                value={country}
                onChange={(e) => setChosenCountry(e.target.value)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              >
                <option value="" disabled>
                  {t('form.phoneCountry')}
                </option>
                {countries.frequent.map(({ iso, name: label }) => (
                  <option key={`frequent-${iso}`} value={iso}>
                    {label} (+{CALLING_CODES[iso]})
                  </option>
                ))}
                <option disabled>──────────</option>
                {countries.others.map(({ iso, name: label }) => (
                  <option key={iso} value={iso}>
                    {label} (+{CALLING_CODES[iso]})
                  </option>
                ))}
              </select>
            </div>
            <input
              id="phone"
              aria-describedby="phone-hint"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={tidyPhone}
              required
              maxLength={40}
              placeholder={t('form.phonePlaceholder')}
              autoComplete="tel"
              className={`${inputClass} !pl-4 min-w-0`}
            />
          </div>
          <p id="phone-hint" className="mt-2 text-sm text-ink-500">
            {t('form.phoneHint')}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600 font-medium">
          {error}
        </p>
      )}

      <p className="text-xs text-ink-500 leading-relaxed">
        {t.rich('form.privacyNote', {
          link: (chunks) => (
            // The policy is written in EN/EL; the other languages get English.
            <Link
              href="/privacy"
              locale={isSourceLocale(locale) ? locale : 'en'}
              className="underline underline-offset-2 hover:text-ink-900"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>

      <button type="submit" disabled={submitting} className="btn-primary w-full disabled:opacity-60">
        {submitting ? t('form.submitting') : t('form.submit')}
      </button>
    </form>
  );
}
