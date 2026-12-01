/** Older CMS records can contain legacy first-party SMS offers. */
const LEGACY_SMS_CLAIMS = [
  /\bsms[\s-]+(?:studio|bridge|wallet|credits?|bundles?|reseller|packages?)\b/i,
  /\b(?:prepaid|free|bundled|managed)[\s-]+(?:bulk[\s-]+)?(?:sms|bundles?)\b/i,
  /\b(?:sms|messaging)[\s-]+top[\s-]?ups?\b/i,
  /\bandroid[\s-]+(?:sms[\s-]+(?:sync[\s-]+)?|sync[\s-]+)?(?:forwarder|bridge)\b/i,
  /\b(?:direct|private|priority)[\s-]+(?:telco[\s-]+|sms[\s-]+)?ss7\b/i,
  /\bmarkchat(?:’s|'s)?\s+wallet\b.{0,60}\bsms\b/i,
  /\/integrations\/pochi-(?:la-biashara|till)-sync(?:[/?#]|$)/i,
];

const AFRICAS_TALKING = /\bafrica[’'ʼ]s[\s-]+talking\b/i;
const PROVIDER_UNAVAILABLE =
  /\b(?:unavailable|unsupported|(?:not|isn[’']t) (?:currently )?(?:available|supported|offered)|(?:not|isn[’']t) (?:an? )?(?:native|supported) (?:sms )?(?:provider|option)|(?:does not|doesn[’']t) support)\b/i;
const CORE_PROVIDER_CLAIM =
  /\b(?:connect(?:s|ed|ing)?|integrat(?:e[sd]?|ing|ions?)|enable[sd]?|configur(?:e[sd]?|ing)|select(?:s|ed)?|choose|api (?:keys?|credentials)|native(?:ly)?|available (?:in|on)|supported (?:sms )?provider|sms gateway|pay(?:ing)? directly|routes? (?:through|via))\b/i;

export function hasLegacySmsOffer(...fields: Array<string | undefined>): boolean {
  return fields.some((field) => field && LEGACY_SMS_CLAIMS.some((claim) => claim.test(field)));
}

export function hasUnsupportedSmsProviderClaim(...fields: Array<string | undefined>): boolean {
  return fields.some((field) =>
    field?.split(/(?<=[.!?])\s+/).some((sentence) => {
      return (
        AFRICAS_TALKING.test(sentence) &&
        CORE_PROVIDER_CLAIM.test(sentence) &&
        !PROVIDER_UNAVAILABLE.test(sentence)
      );
    })
  );
}
