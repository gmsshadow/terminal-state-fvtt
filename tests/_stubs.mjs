/**
 * A minimal stand-in for the parts of the Foundry API the data models touch, so they can be
 * imported and checked in Node. Not a test file itself (the runner only picks up *.test.mjs).
 */
export class Field {
  constructor(a, b) {
    this.options = (a && !(a instanceof Field) && typeof a === "object" && !Array.isArray(a)) ? a : (b ?? {});
  }
  initial() {
    const i = this.options.initial;
    return typeof i === "function" ? i() : structuredClone(i);
  }
}
export class SchemaField extends Field {
  constructor(fields, opts) { super(opts ?? {}); this.fields = fields; }
  initial() { return Object.fromEntries(Object.entries(this.fields).map(([k, f]) => [k, f.initial()])); }
}
export class ArrayField extends Field {
  constructor(el, opts = {}) { super(opts); this.element = el; }
  initial() { return this.options.initial ? super.initial() : []; }
}
export const fields = {
  SchemaField, ArrayField,
  StringField: class extends Field {}, NumberField: class extends Field {}, BooleanField: class extends Field {},
  HTMLField: class extends Field {}, ObjectField: class extends Field {}
};

class Base {}
globalThis.foundry ??= {
  data: { fields },
  abstract: { TypeDataModel: class {} },
  utils: { deepClone: v => structuredClone(v) },
  applications: {
    api: { ApplicationV2: Base, HandlebarsApplicationMixin: C => class extends C {}, DialogV2: Base },
    handlebars: { renderTemplate: async () => "", loadTemplates: async () => {} },
    sheets: { ActorSheetV2: Base, ItemSheetV2: Base },
    ux: { TextEditor: { implementation: {} } },
    instances: new Map()
  }
};
globalThis.Actor ??= class {};
globalThis.Item ??= class {};
globalThis.Roll ??= class {};
globalThis.Combat ??= class {};
globalThis.Hooks ??= { on() {}, once() {} };

/** Build a data model instance from its schema defaults plus a deep patch, then derive. */
export function makeData(Model, patch = {}) {
  const data = merge(new SchemaField(Model.defineSchema()).initial(), structuredClone(patch));
  const inst = Object.assign(Object.create(Model.prototype), data);
  inst.prepareDerivedData?.();
  return inst;
}

export function merge(target, patch) {
  for (const [k, v] of Object.entries(patch)) {
    const plain = v && typeof v === "object" && !Array.isArray(v);
    if (plain && target[k] && typeof target[k] === "object" && !Array.isArray(target[k])) merge(target[k], v);
    else target[k] = v;
  }
  return target;
}

/** Check a value against a schema: known keys only, string choices respected. */
export function validate(field, value, path = "system", out = []) {
  if (field instanceof SchemaField) {
    if (!value || typeof value !== "object") { out.push(`${path}: not an object`); return out; }
    for (const k of Object.keys(value)) if (!(k in field.fields)) out.push(`${path}.${k}: unknown key`);
    for (const [k, f] of Object.entries(field.fields)) if (k in value) validate(f, value[k], `${path}.${k}`, out);
  } else if (field instanceof ArrayField) {
    if (!Array.isArray(value)) out.push(`${path}: not an array`);
    else value.forEach((v, i) => validate(field.element, v, `${path}[${i}]`, out));
  } else if (field.options?.choices && !field.options.choices.includes(value)) {
    out.push(`${path}: "${value}" not in ${field.options.choices.join("|")}`);
  }
  return out;
}
