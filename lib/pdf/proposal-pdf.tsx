// The client-ready PDF of a proposal. The wording comes from renderProposal(),
// so the screen preview and the PDF cannot drift apart. Server only.
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  Document,
  Font,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import * as fontkit from "fontkit";
import type { ProposalDetails } from "@/lib/pdf/details";
import {
  documentTexts,
  type Block,
  type ProposalDocument,
} from "@/lib/proposal/template";

// next.config.ts ships this folder with the proposal routes.
const fontFile = (weight: "Regular" | "Bold") =>
  path.join(process.cwd(), "lib/pdf/fonts", `NotoSans-${weight}.ttf`);

const FAMILY = "Noto Sans";
Font.register({
  family: FAMILY,
  fonts: [
    { src: fontFile("Regular") },
    { src: fontFile("Bold"), fontWeight: "bold" },
  ],
});

// Words are never hyphenated. Only one too long for a line, such as a web
// address, may break, so that it cannot run off the page.
const LONGEST_WORD = 40;
Font.registerHyphenationCallback((word) => {
  if (word.length <= LONGEST_WORD) return [word];
  // A null hyphen adds none, so an address is not changed where it breaks.
  const parts = word.match(/.{1,8}/gu)!.map((string) => ({ string, hyphen: null }));
  return parts as unknown as string[];
});

/** The font has no shape for these, so they would print blank or garbled. */
export class UnsupportedCharactersError extends Error {
  constructor(readonly characters: string[]) {
    super(`The PDF font cannot display: ${characters.join(" ")}`);
  }
}

// Zero-width characters often arrive with pasted text and print nothing.
const clean = (text: string) =>
  text.replace(/\t/g, " ").replace(/[\u200B\u2060\uFEFF]/g, "");

let font: fontkit.Font | undefined;

/** Throws UnsupportedCharactersError if the PDF could not show all of it. */
export function checkCharacters(proposal: ProposalDocument) {
  font ??= fontkit.create(readFileSync(fontFile("Regular"))) as fontkit.Font;
  const missing = new Set<string>();
  for (const character of documentTexts(proposal).map(clean).join("")) {
    if (character === "\n") continue;
    if (!font.hasGlyphForCodePoint(character.codePointAt(0)!)) {
      missing.add(character);
    }
  }
  if (missing.size > 0) throw new UnsupportedCharactersError([...missing]);
}

const textsOf = (block: Block) =>
  block.type === "list" ? block.items : [block.text];

// The app's accent (app/globals.css), with neutrals to match.
const BRAND = "#4338ca";
const TINT = "#eef2ff";
const INK = "#18181b";
const GREY = "#5f5f68";
const RULE = "#e4e4e7";
const SIDE = 56;

const styles = StyleSheet.create({
  page: {
    fontFamily: FAMILY,
    fontSize: 10.5,
    color: INK,
    paddingTop: 84,
    paddingBottom: 72,
    paddingHorizontal: SIDE,
    // Ligatures lose letters when the text is copied or searched.
    fontFeatureSettings: { liga: 0 },
  },
  band: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 8,
    backgroundColor: BRAND,
  },
  header: {
    position: "absolute",
    top: 30,
    left: SIDE,
    right: SIDE,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: RULE,
  },
  wordmark: { fontSize: 15, fontWeight: "bold", color: BRAND },
  reference: { fontSize: 9, color: GREY },
  // Line height is set here, not on the page, which would hide the footer. It
  // is multiplied by the font size on the same style, so both are needed.
  body: { fontSize: 10.5, lineHeight: 1.5 },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    lineHeight: 1.3,
    marginBottom: 12,
  },
  details: {
    flexDirection: "row",
    flexWrap: "wrap",
    backgroundColor: TINT,
    borderLeftWidth: 3,
    borderLeftColor: BRAND,
    paddingTop: 12,
    paddingBottom: 2,
    paddingHorizontal: 14,
    marginBottom: 6,
  },
  detail: { width: "50%", paddingRight: 10, marginBottom: 10 },
  label: { fontSize: 8.5, color: GREY },
  heading: {
    fontSize: 13,
    fontWeight: "bold",
    color: BRAND,
    borderBottomWidth: 1,
    borderBottomColor: RULE,
    paddingBottom: 3,
    marginTop: 14,
    marginBottom: 8,
  },
  subheading: { fontWeight: "bold", marginTop: 4, marginBottom: 4 },
  paragraph: { marginBottom: 8 },
  item: { paddingLeft: 14, marginBottom: 4 },
  bullet: { position: "absolute", left: 2, color: BRAND },
  list: { marginBottom: 4 },
  footer: {
    position: "absolute",
    bottom: 32,
    left: SIDE,
    right: SIDE,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: RULE,
    paddingTop: 8,
    fontSize: 9,
    color: GREY,
  },
});

// Room a heading needs below it, or it moves to the next page with its text.
const AHEAD = 60;
// Shorter items stay whole, so a bullet is never parted from its text.
const LONG_ITEM = 600;

function BlockView({ block }: { block: Block }) {
  if (block.type === "subheading") {
    return (
      <Text style={styles.subheading} minPresenceAhead={AHEAD}>
        {clean(block.text)}
      </Text>
    );
  }
  if (block.type === "list") {
    return (
      <View style={styles.list}>
        {block.items.map((item, index) => (
          <View key={index} style={styles.item} wrap={item.length > LONG_ITEM}>
            <Text style={styles.bullet}>•</Text>
            <Text>{clean(item)}</Text>
          </View>
        ))}
      </View>
    );
  }
  return <Text style={styles.paragraph}>{clean(block.text)}</Text>;
}

// A shorter section, such as the price, moves to the next page as one piece.
const LONG_SECTION = 1200;

// The closing line and sign-off at the end of the template.
const SIGN_OFF_BLOCKS = 4;

function Detail({ label, values }: { label: string; values: string[] }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.label}>{label}</Text>
      {values.map((value, index) => (
        <Text key={index}>{clean(value)}</Text>
      ))}
    </View>
  );
}

function ProposalPdf({
  proposal,
  details,
}: {
  proposal: ProposalDocument;
  details: ProposalDetails;
}) {
  return (
    <Document title={proposal.title} author="Koya Talent">
      <Page size="A4" style={styles.page}>
        <View style={styles.band} fixed />
        <View style={styles.header} fixed>
          <Text style={styles.wordmark}>Koya Talent</Text>
          <Text style={styles.reference}>Proposal {details.reference}</Text>
        </View>
        <View style={styles.body}>
          <Text style={styles.title}>{clean(proposal.title)}</Text>
          <View style={styles.details}>
            <Detail label="Prepared for" values={[details.client, details.company]} />
            <Detail label="Prepared by" values={[details.preparedBy, "Koya Talent"]} />
            <Detail label="Date issued" values={[details.issued]} />
            <Detail label="Valid until" values={[details.validUntil]} />
            <Detail label="Date of call" values={[details.callDate]} />
            <Detail label="Reference" values={[details.reference]} />
          </View>
          {proposal.sections.map((section, index) => {
            const last = index === proposal.sections.length - 1;
            const split = last ? -SIGN_OFF_BLOCKS : section.blocks.length;
            const length = section.blocks.flatMap(textsOf).join("").length;
            return (
              <View key={section.heading} wrap={length > LONG_SECTION}>
                <Text style={styles.heading} minPresenceAhead={AHEAD}>
                  {section.heading}
                </Text>
                {section.blocks.slice(0, split).map((block, i) => (
                  <BlockView key={i} block={block} />
                ))}
                {last && (
                  <View wrap={false}>
                    {section.blocks.slice(split).map((block, i) => (
                      <BlockView key={i} block={block} />
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>
        <View style={styles.footer} fixed>
          <Text>Koya Talent</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

export async function renderProposalPdf(
  proposal: ProposalDocument,
  details: ProposalDetails,
): Promise<Buffer> {
  checkCharacters(proposal);
  return renderToBuffer(<ProposalPdf proposal={proposal} details={details} />);
}
