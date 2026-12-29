import { useId, type ReactNode } from "react";
import {
  isInUse,
  type FieldErrors,
  type FieldId,
  type NdaValues,
} from "@/lib/nda-values";

type FormState = {
  values: NdaValues;
  errors: FieldErrors;
  onChange: (field: FieldId, value: string) => void;
};

/** The fields of the NDA cover page. Each input's id is its field name. */
export function NdaForm(form: FormState) {
  return (
    <div className="space-y-10">
      <Section title="The agreement">
        <TextField
          {...form}
          field="purpose"
          label="Purpose"
          hint="How each party may use the other’s confidential information"
          rows={3}
        />
        <TextField {...form} field="effectiveDate" label="Effective date" type="date" />
        <TermField
          {...form}
          field="mndaTerm"
          yearsField="mndaTermYears"
          label="MNDA term"
          hint="How long the agreement lasts"
          openEnded={{ value: "untilTerminated", label: "Until either party ends it" }}
        />
        <TermField
          {...form}
          field="confidentialityTerm"
          yearsField="confidentialityYears"
          label="Term of confidentiality"
          hint="How long confidential information stays protected"
          openEnded={{ value: "perpetual", label: "Forever" }}
        />
        <TextField
          {...form}
          field="governingLaw"
          label="Governing law"
          hint="US state whose laws apply, such as Delaware"
        />
        <TextField
          {...form}
          field="jurisdiction"
          label="Jurisdiction"
          hint="Where disputes are heard: a city or county and state, such as New Castle, DE"
        />
        <TextField
          {...form}
          field="modifications"
          label="MNDA modifications (optional)"
          hint="Any changes to the standard terms. Leave empty if there are none."
          rows={3}
        />
      </Section>
      <PartySection {...form} party="party1" title="Party 1" />
      <PartySection {...form} party="party2" title="Party 2" />
    </div>
  );
}

function PartySection({
  party,
  title,
  ...form
}: FormState & { party: "party1" | "party2"; title: string }) {
  return (
    <Section title={title}>
      <TextField {...form} field={`${party}Company`} label="Company" />
      <TextField {...form} field={`${party}Name`} label="Name of person signing" />
      <TextField {...form} field={`${party}Title`} label="Job title (optional)" />
      <TextField
        {...form}
        field={`${party}Address`}
        label="Notice address"
        hint="Email or postal address for formal notices"
        rows={2}
      />
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-6">
      <legend className="mb-4 font-heading text-xl font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

const INPUT_STYLE =
  "w-full rounded-sm border border-line bg-white px-3 py-2 text-base aria-invalid:border-2 aria-invalid:border-alert disabled:bg-desk disabled:text-muted";

function TextField({
  values,
  errors,
  onChange,
  field,
  label,
  hint,
  type = "text",
  rows,
}: FormState & {
  field: FieldId;
  label: string;
  hint?: string;
  type?: "text" | "date";
  rows?: number;
}) {
  const messageId = useId();
  const error = errors[field];
  const input = {
    id: field,
    value: values[field],
    onChange: (event: { target: { value: string } }) =>
      onChange(field, event.target.value),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": hint || error ? messageId : undefined,
    className: INPUT_STYLE,
  };

  return (
    <div>
      <label htmlFor={field} className="mb-1 block font-semibold">
        {label}
      </label>
      {rows ? <textarea rows={rows} {...input} /> : <input type={type} {...input} />}
      <Messages id={messageId} hint={hint} error={error} />
    </div>
  );
}

/** A choice between a number of years and an open-ended term. */
function TermField({
  values,
  errors,
  onChange,
  field,
  yearsField,
  label,
  hint,
  openEnded,
}: FormState & {
  field: "mndaTerm" | "confidentialityTerm";
  yearsField: "mndaTermYears" | "confidentialityYears";
  label: string;
  hint: string;
  openEnded: { value: string; label: string };
}) {
  const messageId = useId();
  const error = errors[yearsField];
  const radio = (value: string) => ({
    type: "radio",
    name: field,
    value,
    checked: values[field] === value,
    onChange: () => onChange(field, value),
    className: "size-4 accent-ink",
  });

  return (
    <fieldset aria-describedby={messageId}>
      <legend className="mb-1 font-semibold">{label}</legend>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2">
          <input {...radio("fixed")} />
          Fixed term
        </label>
        <input
          id={yearsField}
          aria-label={`${label} in years`}
          inputMode="numeric"
          value={values[yearsField]}
          onChange={(event) => onChange(yearsField, event.target.value)}
          disabled={!isInUse(yearsField, values)}
          aria-invalid={error ? true : undefined}
          aria-describedby={messageId}
          className={`${INPUT_STYLE} max-w-14 text-center`}
        />
        <span>{values[yearsField].trim() === "1" ? "year" : "years"}</span>
      </div>
      <label className="flex items-center gap-2 py-1">
        <input {...radio(openEnded.value)} />
        {openEnded.label}
      </label>
      <Messages id={messageId} hint={hint} error={error} />
    </fieldset>
  );
}

function Messages({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <div id={id} className="mt-1 text-sm">
      {error && <p className="font-semibold text-alert">{error}</p>}
      {hint && <p className="text-muted">{hint}</p>}
    </div>
  );
}
