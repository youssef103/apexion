/** Provider logo id for a feature that is a connection to one outside service. */
const FEATURE_PROVIDERS: Record<string, string> = {
  marketingEmailBrevo: "brevo",
  marketingEmailMailchimp: "mailchimp",
  adsMeta: "facebook",
  adsGoogle: "google",
  adsLinkedin: "linkedin",
};

export function featureProviderId(featureId: string): string | null {
  if (featureId.startsWith("social:")) return featureId.slice("social:".length);
  return FEATURE_PROVIDERS[featureId] ?? null;
}
