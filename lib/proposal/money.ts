// Money amounts in Claude's text that the salesperson did not quote.

const number = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const scale = String.raw`(?:\s?(?:k|m|bn)|\s(?:thousand|million|billion))(?![a-z])`;
const code = String.raw`₦|\$|£|€|(?<![a-z])(?:NGN|USD|GBP|EUR)`;
// A bare N means naira only before a figure that looks like money.
const bareNaira = String.raw`(?<![a-z])N(?=\d{1,3},\d{3}|[\d.]+(?:k|m|bn)(?![a-z]))`;
const word = String.raw`(?:naira|dollars?|pounds?|euros?|NGN|USD|GBP|EUR)(?![a-z])`;

const money = new RegExp(
  `(?:(?<before>${code}|${bareNaira})\\s?(?<first>${number})(?<firstScale>${scale})?)` +
    `|(?:(?<second>${number})(?<secondScale>${scale})?\\s?(?<after>${word}))`,
  "gi",
);
const figure = new RegExp(`(?<value>${number})(?<scale>${scale})?`, "gi");

const currencies: Record<string, string> = {
  "₦": "NGN", n: "NGN", ngn: "NGN", naira: "NGN",
  $: "USD", usd: "USD", dollar: "USD", dollars: "USD",
  "£": "GBP", gbp: "GBP", pound: "GBP", pounds: "GBP",
  "€": "EUR", eur: "EUR", euro: "EUR", euros: "EUR",
};
const multipliers: Record<string, number> = {
  k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9,
};

const valueOf = (digits: string, suffix?: string) =>
  Number(digits.replaceAll(",", "")) *
  (suffix ? multipliers[suffix.trim().toLowerCase()] : 1);

function amounts(text: string) {
  return [...text.matchAll(money)].map((match) => {
    const g = match.groups!;
    return {
      text: match[0].trim(),
      currency: currencies[(g.before ?? g.after).toLowerCase()],
      value: valueOf(g.first ?? g.second, g.firstScale ?? g.secondScale),
    };
  });
}

export function unquotedAmounts(
  texts: string[],
  pricing: string | null,
): string[] {
  const quoted = amounts(pricing ?? "");
  // A figure quoted without a currency matches any currency.
  const bare = [...(pricing ?? "").replace(money, " ").matchAll(figure)].map(
    (match) => valueOf(match.groups!.value, match.groups!.scale),
  );
  const found = texts
    .flatMap(amounts)
    .filter(
      ({ currency, value }) =>
        !bare.includes(value) &&
        !quoted.some((q) => q.value === value && q.currency === currency),
    )
    .map((amount) => amount.text);
  return [...new Set(found)];
}
