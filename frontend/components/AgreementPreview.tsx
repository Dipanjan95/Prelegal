import { memo } from "react";
import type { AgreementDocument, Block, Inline, Section } from "@/lib/document";

/** Shows the agreement as paper stapled to a lawyer's blue backing sheet. */
export function AgreementPreview({ agreement }: { agreement: AgreementDocument }) {
  return (
    <div className="mx-auto max-w-[52rem] space-y-8">
      {agreement.sections.map((section, index) => (
        <PreviewSection key={index} {...section} />
      ))}
    </div>
  );
}

/** The standard terms are long and never change, so they are only drawn once. */
const PreviewSection = memo(function PreviewSection({ blocks, footnote }: Section) {
  return (
    <div className="relative bg-blueback px-2 pt-9 pb-2 sm:px-3 sm:pb-3">
      <Staple className="left-1/4" />
      <Staple className="right-1/4" />
      <div className="bg-white px-5 py-8 text-sm leading-relaxed text-black sm:px-12 sm:py-12">
        {blocks.map((block, index) => (
          <PreviewBlock key={index} block={block} />
        ))}
        {footnote && <p className="mt-8 text-xs text-neutral-600">{footnote}</p>}
      </div>
    </div>
  );
});

function Staple({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`absolute top-4 h-[3px] w-7 rounded-full bg-[#dfe5ee] shadow-[0_1px_1px_#41587c] ${className}`}
    />
  );
}

const HEADINGS = {
  1: { tag: "h2", className: "mb-4 text-2xl font-bold" },
  2: { tag: "h3", className: "mb-2 font-bold" },
  3: { tag: "h4", className: "mt-5 mb-1 text-base font-bold" },
} as const;

/** By depth. The second level lines up with the first, whose text is a title. */
const CLAUSE_INDENTS = ["", "", "ml-10", "ml-20"];

const CELL = "border border-black p-1.5 wrap-anywhere sm:p-2";

function PreviewBlock({ block }: { block: Block }) {
  switch (block.kind) {
    case "heading": {
      const { tag: Heading, className } = HEADINGS[block.level];
      return (
        <Heading className={className}>
          <Inlines content={block.content} />
        </Heading>
      );
    }
    case "paragraph":
      return (
        <p className="mb-3 wrap-anywhere whitespace-pre-line">
          <Inlines content={block.content} />
        </p>
      );
    case "clause":
      return (
        <div className={`mb-3 flex ${CLAUSE_INDENTS[block.depth]}`}>
          <span className="w-10 shrink-0">{block.label}</span>
          <p className="min-w-0">
            <Inlines content={block.content} />
          </p>
        </div>
      );
    case "details":
      return (
        <dl className="mb-6 border-t border-black">
          {block.rows.map(({ label, content }) => (
            <div key={label} className="gap-4 border-b border-neutral-400 py-2 sm:flex">
              <dt className="shrink-0 font-bold sm:w-1/3">{label}</dt>
              <dd className="min-w-0 flex-1 wrap-anywhere whitespace-pre-line">
                <Inlines content={content} />
              </dd>
            </div>
          ))}
        </dl>
      );
    case "option":
      return (
        <div className="mb-1.5 flex gap-2.5">
          <span
            role="img"
            aria-label={block.ticked ? "Selected:" : "Not selected:"}
            className="mt-1 flex size-3.5 shrink-0 items-center justify-center border border-black text-[0.65rem] font-bold"
          >
            {block.ticked && "X"}
          </span>
          <p>
            <Inlines content={block.content} />
          </p>
        </div>
      );
    case "table": {
      const [header, ...rows] = block.rows;
      return (
        <table className="my-5 w-full table-fixed border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr>
              {header.map((content, index) => (
                <th key={index} className={`${CELL} ${index === 0 ? "w-[30%] sm:w-1/4" : ""}`}>
                  <Inlines content={content} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, ...cells], rowIndex) => (
              <tr key={rowIndex} className="h-10 align-top">
                <th scope="row" className={CELL}>
                  <Inlines content={label} />
                </th>
                {cells.map((content, index) => (
                  <td key={index} className={`${CELL} whitespace-pre-line`}>
                    <Inlines content={content} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
  }
}

function Inlines({ content }: { content: Inline[] }) {
  return content.map((part, index) => {
    if (part.missing) {
      return (
        <mark key={index} className="bg-highlight px-1 text-black">
          {part.text}
        </mark>
      );
    }
    if (part.href) {
      return (
        <a key={index} href={part.href} className="text-[#1f4e9e] underline" target="_blank" rel="noreferrer">
          {part.text}
        </a>
      );
    }
    if (part.variable) {
      return (
        <span key={index} className={`bg-variable ${part.bold ? "font-bold" : ""}`}>
          {part.text}
        </span>
      );
    }
    if (part.bold) return <strong key={index}>{part.text}</strong>;
    if (part.hint) {
      return (
        <span key={index} className="text-xs font-normal text-neutral-600">
          {part.text}
        </span>
      );
    }
    return part.text;
  });
}
