import { InkLink } from "./InkLink";

/** UTM format suggested by Coingecko's attribution guide. */
const COINGECKO_API_URL = "https://www.coingecko.com/en/api?utm_source=safesettle&utm_medium=referral";

/**
 * Text attribution required wherever Coingecko API data is shown
 * (brand.coingecko.com/resources/attribution-guide): a credit linked to the API page,
 * placed directly above or below the data.
 */
export function CoingeckoCredit() {
  return (
    <InkLink href={COINGECKO_API_URL} external tone="muted">
      Powered by Coingecko API
    </InkLink>
  );
}
