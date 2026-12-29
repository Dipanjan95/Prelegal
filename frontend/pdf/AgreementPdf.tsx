import {
  Document,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ComponentProps } from "react";
import { DRAFT_NOTICE } from "@/lib/disclaimer";
import type { AgreementDocument, Block, Inline } from "@/lib/document";
import { PDF_FONT } from "./fonts";

// react-pdf multiplies a line height by the font size set in the same style, so
// they belong together. Do not set a line height on the page: react-pdf applies
// it to the footer again on every page, until it is too large to draw.
const body = { fontSize: 9.5, lineHeight: 1.45 };

const styles = StyleSheet.create({
  page: {
    paddingTop: 54,
    paddingBottom: 64,
    paddingHorizontal: 60,
    fontFamily: PDF_FONT,
    color: "#000",
  },
  heading1: { fontSize: 17, fontWeight: "bold", marginBottom: 10 },
  heading2: { fontSize: 10, fontWeight: "bold", marginBottom: 5 },
  heading3: { fontSize: 11, fontWeight: "bold", marginTop: 8, marginBottom: 2 },
  paragraph: { marginBottom: 6, ...body },
  numbered: { flexDirection: "row", marginBottom: 7 },
  clauseLabel: { width: 28, ...body },
  details: { marginBottom: 10, borderTop: "0.75pt solid #000" },
  detail: {
    flexDirection: "row",
    paddingVertical: 4,
    borderBottom: "0.5pt solid #999",
  },
  detailLabel: { width: "32%", paddingRight: 8, fontWeight: "bold", ...body },
  option: { flexDirection: "row", marginBottom: 3 },
  tickBox: {
    width: 10,
    height: 10,
    marginTop: 2,
    marginRight: 7,
    border: "1pt solid #000",
    fontSize: 7,
    fontWeight: "bold",
    lineHeight: 1.15,
    textAlign: "center",
  },
  itemText: { flex: 1, ...body },
  table: { marginVertical: 8, borderTop: "0.75pt solid #000" },
  row: {
    flexDirection: "row",
    minHeight: 30,
    borderBottom: "0.75pt solid #000",
    borderLeft: "0.75pt solid #000",
  },
  cell: { padding: 4, borderRight: "0.75pt solid #000", ...body },
  headerCell: { fontWeight: "bold" },
  labelCell: { width: "24%", fontWeight: "bold" },
  partyCell: { width: "38%" },
  hint: { fontSize: 8, fontWeight: "normal", color: "#555" },
  link: { color: "#1f4e9e" },
  footer: {
    position: "absolute",
    bottom: 30,
    left: 60,
    right: 60,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: "#555",
  },
  draftNotice: {
    position: "absolute",
    bottom: 16,
    left: 60,
    right: 60,
    fontSize: 8,
    fontWeight: "bold",
  },
});

const HEADING_STYLES = {
  1: styles.heading1,
  2: styles.heading2,
  3: styles.heading3,
};

export function AgreementPdf({ agreement }: { agreement: AgreementDocument }) {
  return (
    <Document title={agreement.title} language="en-US">
      {agreement.sections.map(({ blocks, footnote }, index) => (
        <Page key={index} size="LETTER" style={styles.page}>
          {blocks.map((block, blockIndex) => (
            <PdfBlock
              key={blockIndex}
              block={block}
              next={blocks[blockIndex + 1]}
            />
          ))}
          <View fixed style={styles.footer}>
            <Text>{footnote}</Text>
            <Text
              render={({ pageNumber, totalPages }) =>
                `Page ${pageNumber} of ${totalPages}`
              }
            />
          </View>
          <Text fixed style={styles.draftNotice}>
            {DRAFT_NOTICE}
          </Text>
        </Page>
      ))}
    </Document>
  );
}

/** By depth. The second level lines up with the first, whose text is a title. */
const CLAUSE_INDENTS = [0, 0, 28, 56];

/** Text longer than this can be split between pages. */
const LONGEST_UNSPLIT_TEXT = 1200;

/** Room for the signature table, to keep it on the same page as its statement. */
const TABLE_HEIGHT = 320;

/**
 * Text whose lines only break at spaces. Otherwise react-pdf adds a hyphen when a
 * line breaks where the style changes, such as before the comma in "**Fees**,".
 */
function AgreementText(props: ComponentProps<typeof Text>) {
  return <Text hyphenationPenalty={NEVER_BREAK} {...props} />;
}

/** The value that react-pdf's line breaking treats as infinite. */
const NEVER_BREAK = 10_000;

function PdfBlock({ block, next }: { block: Block; next?: Block }) {
  switch (block.kind) {
    case "heading":
      return (
        <AgreementText style={HEADING_STYLES[block.level]} minPresenceAhead={40}>
          <PdfInlines content={block.content} />
        </AgreementText>
      );
    case "paragraph":
      return (
        <AgreementText
          style={styles.paragraph}
          minPresenceAhead={next?.kind === "table" ? TABLE_HEIGHT : undefined}
        >
          <PdfInlines content={block.content} />
        </AgreementText>
      );
    case "clause":
      return (
        <View
          style={[styles.numbered, { marginLeft: CLAUSE_INDENTS[block.depth] }]}
          wrap={isLong(block.content)}
          // Keep a title, or the start of a list, with the clause that follows it.
          minPresenceAhead={next?.kind === "clause" && next.depth > block.depth ? 40 : undefined}
        >
          <AgreementText style={styles.clauseLabel}>{block.label}</AgreementText>
          <AgreementText style={styles.itemText}>
            <PdfInlines content={block.content} />
          </AgreementText>
        </View>
      );
    case "details":
      return (
        <View style={styles.details}>
          {block.rows.map(({ label, content }) => (
            <View key={label} style={styles.detail} wrap={isLong(content)}>
              <AgreementText style={styles.detailLabel}>{label}</AgreementText>
              <AgreementText style={styles.itemText}>
                <PdfInlines content={content} />
              </AgreementText>
            </View>
          ))}
        </View>
      );
    case "option":
      return (
        <View style={styles.option} wrap={false}>
          <Text style={styles.tickBox}>{block.ticked ? "X" : ""}</Text>
          <AgreementText style={styles.itemText}>
            <PdfInlines content={block.content} />
          </AgreementText>
        </View>
      );
    case "table":
      return (
        <View style={styles.table}>
          {block.rows.map((cells, rowIndex) => (
            <View key={rowIndex} style={styles.row} wrap={false}>
              {cells.map((content, cellIndex) => (
                <AgreementText
                  key={cellIndex}
                  style={[
                    styles.cell,
                    rowIndex === 0 ? styles.headerCell : {},
                    cellIndex === 0 ? styles.labelCell : styles.partyCell,
                  ]}
                >
                  <PdfInlines content={content} />
                </AgreementText>
              ))}
            </View>
          ))}
        </View>
      );
  }
}

function isLong(content: Inline[]): boolean {
  const length = content.reduce((total, part) => total + part.text.length, 0);
  return length > LONGEST_UNSPLIT_TEXT;
}

function PdfInlines({ content }: { content: Inline[] }) {
  return content.map((part, index) => {
    if (part.href) {
      return (
        <Link key={index} src={part.href} style={styles.link}>
          {part.text}
        </Link>
      );
    }
    if (part.bold || part.variable) {
      return (
        <Text
          key={index}
          style={{
            fontWeight: part.bold ? "bold" : undefined,
            backgroundColor: part.variable ? "#e3eefa" : undefined,
          }}
        >
          {part.text}
        </Text>
      );
    }
    if (part.hint) {
      return (
        <Text key={index} style={styles.hint}>
          {part.text}
        </Text>
      );
    }
    return part.text;
  });
}
