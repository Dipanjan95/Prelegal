import { useId, type ReactNode } from "react";
import {
  fieldsOf,
  isActive,
  NONE,
  partyFields,
  type Definition,
  type Field,
  type Values,
} from "@/lib/definitions";
import type { Errors } from "@/lib/values";
import { INPUT_STYLE, LABEL_STYLE } from "./styles";

type FormState = {
  values: Values;
  errors: Errors;
  onChange: (id: string, value: string) => void;
};

/** The fields of an agreement's cover page. Each input's id is its field's id. */
export function AgreementForm({
  definition,
  ...form
}: FormState & { definition: Definition }) {
  const allFields = fieldsOf(definition);
  const inputs = (fields: Field[]) =>
    fields
      .filter((field) => isActive(field, allFields, form.values))
      .map((field) => <FieldInput key={field.id} {...form} field={field} />);

  return (
    <div className="space-y-10">
      {definition.groups.map(({ title, fields }) => (
        <Section key={title} title={title}>
          {inputs(fields)}
        </Section>
      ))}
      {([0, 1] as const).map((index) => (
        <Section key={index} title={definition.parties[index].role}>
          {inputs(partyFields(definition, index))}
        </Section>
      ))}
    </div>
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

type FieldProps = FormState & { field: Field };

function FieldInput(props: FieldProps) {
  switch (props.field.type) {
    case "choice":
      return <ChoiceField {...props} />;
    case "term":
      return <TermField {...props} />;
    default:
      return <TextField {...props} />;
  }
}

const ROWS = { long: 3, wording: 3, address: 2 } as const;

function TextField({ values, errors, onChange, field }: FieldProps) {
  const messageId = useId();
  const { id, type, need } = field;
  const error = errors[id];
  const isNone = need === "decide" && values[id] === NONE;
  const input = {
    id,
    value: isNone ? "" : values[id],
    onChange: (event: { target: { value: string } }) => onChange(id, event.target.value),
    disabled: isNone,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": messageId,
    className: INPUT_STYLE,
  };

  return (
    <div>
      <label htmlFor={id} className={LABEL_STYLE}>
        {field.label}
        {need === "optional" && " (optional)"}
      </label>
      {type in ROWS ? (
        <textarea rows={ROWS[type as keyof typeof ROWS]} {...input} />
      ) : (
        <input type={type === "date" ? "date" : "text"} {...input} />
      )}
      <Messages id={messageId} hint={field.hint} help={field.help} error={error} />
      {need === "decide" && (
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={isNone}
            onChange={(event) => onChange(id, event.target.checked ? NONE : "")}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            <span className="sr-only">{field.label}: </span>
            <strong>None.</strong> {field.ifNone}
          </span>
        </label>
      )}
    </div>
  );
}

function ChoiceField({ values, errors, onChange, field }: FieldProps) {
  const messageId = useId();
  return (
    <fieldset aria-describedby={messageId}>
      <legend className={LABEL_STYLE}>{field.label}</legend>
      {field.options!.map((option, index) => (
        <label key={option} className="flex items-center gap-2 py-1">
          <input
            // The list of errors links to the first option.
            id={index === 0 ? field.id : undefined}
            type="radio"
            name={field.id}
            value={option}
            checked={values[field.id] === option}
            onChange={() => onChange(field.id, option)}
            className="size-4 accent-primary"
          />
          {option}
        </label>
      ))}
      <Messages id={messageId} hint={field.hint} error={errors[field.id]} />
    </fieldset>
  );
}

/** A choice between a number of years and an open-ended term. */
function TermField({ values, errors, onChange, field }: FieldProps) {
  const messageId = useId();
  const yearsId = field.years!;
  const openEnded = field.openEnded!;
  const error = errors[yearsId];
  const radio = (value: string) => ({
    type: "radio",
    name: field.id,
    value,
    checked: values[field.id] === value,
    onChange: () => onChange(field.id, value),
    className: "size-4 accent-primary",
  });

  return (
    <fieldset aria-describedby={messageId}>
      <legend className={LABEL_STYLE}>{field.label}</legend>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2">
          <input {...radio("fixed")} />
          Fixed term
        </label>
        <input
          id={yearsId}
          aria-label={`${field.label} in years`}
          inputMode="numeric"
          value={values[yearsId]}
          onChange={(event) => onChange(yearsId, event.target.value)}
          disabled={values[field.id] !== "fixed"}
          aria-invalid={error ? true : undefined}
          aria-describedby={messageId}
          className={`${INPUT_STYLE} max-w-14 text-center`}
        />
        <span>{values[yearsId].trim() === "1" ? "year" : "years"}</span>
      </div>
      <label className="flex items-center gap-2 py-1">
        <input {...radio(openEnded.value)} />
        {openEnded.label}
      </label>
      <Messages id={messageId} hint={field.hint} error={error} />
    </fieldset>
  );
}

function Messages({
  id,
  hint,
  help,
  error,
}: {
  id: string;
  hint?: string;
  help?: string;
  error?: string;
}) {
  return (
    <div id={id} className="mt-1 text-sm">
      {error && <p className="font-semibold text-alert">{error}</p>}
      {hint && <p className="text-muted">{hint}</p>}
      {help && <p className="mt-1 text-muted">{help}</p>}
    </div>
  );
}
