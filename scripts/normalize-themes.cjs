"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { TextDecoder } = require("node:util");
const schema = require("./theme-schema.json");

const root = path.resolve(__dirname, "..");
const uiKeys = Object.keys(schema.colors);
const textMateFields = ["foreground", "fontStyle"];
const semanticFields = [
  "foreground",
  "fontStyle",
  "bold",
  "italic",
  "underline",
];
const uiAliases = { ...schema.uiAliases, ...schema.deprecatedUI };
const rootFields = [
  "name",
  "type",
  "semanticHighlighting",
  "colors",
  "tokenColors",
  "semanticTokenColors",
];
const hexPattern = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const fontPattern = /^(?:(?:italic|bold|underline|strikethrough)(?: +|$))*$/;
const scopePattern = /^[\w-]+(?:\.[\w-]+)*(?: [\w-]+(?:\.[\w-]+)*)*$/;
const semanticPattern =
  /^(?:[\w]+[-\w+]*|\*)(?:\.[\w]+[-\w+]*)*(?::[\w]+[-\w+]*)?$/;

function isHex(value) {
  return typeof value === "string" && hexPattern.test(value);
}

function parseJson(text, label) {
  try {
    const value = JSON.parse(text);
    const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}\[\]:,]|[^\s{}\[\]:,"]+/g);
    let index = 0;
    function walk() {
      const token = tokens[index++];
      if (token === "{") {
        const keys = new Set();
        while (tokens[index] !== "}") {
          const key = JSON.parse(tokens[index++]);
          assert(
            !keys.has(key),
            "Duplicate JSON property " + JSON.stringify(key),
          );
          keys.add(key);
          index++; // Colon.
          walk();
          if (tokens[index] === ",") index++;
        }
        index++;
      } else if (token === "[") {
        while (tokens[index] !== "]") {
          walk();
          if (tokens[index] === ",") index++;
        }
        index++;
      }
    }
    walk();
    return value;
  } catch (error) {
    throw new Error(label + ": " + error.message, { cause: error });
  }
}

function readText(file) {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    fs.readFileSync(file),
  );
}

function rgba(hex) {
  const digits = hex.slice(1);
  const pairs =
    digits.length <= 4
      ? [...digits].map((d) => d.repeat(2))
      : digits.match(/../g);
  const channels = pairs.map((pair) => parseInt(pair, 16));
  if (channels.length === 3) channels.push(255);
  return channels;
}

function color(recipe, resolve, palette, type) {
  if (typeof recipe === "string")
    return recipe.startsWith("@") ? palette[recipe] : resolve(recipe);
  const [op, first, second, third, fourth] = recipe;
  if (op === "lightDark")
    return color(type === "light" ? first : second, resolve, palette, type);
  if (op === "oneOf") {
    const options = recipe
      .slice(1)
      .map((option) => color(option, resolve, palette, type));
    return options.find((hex) => rgba(hex)[3] !== 0) ?? options[0];
  }
  const [r, g, b, a] = rgba(color(first, resolve, palette, type));
  let channels;
  switch (op) {
    case "transparent":
      channels = [r, g, b, a * second];
      break;
    case "lighten":
      channels = [r, g, b]
        .map((channel) => channel + (255 - channel) * second)
        .concat(a);
      break;
    case "darken":
      channels = [r, g, b].map((channel) => channel * (1 - second)).concat(a);
      break;
    case "lessProminent": {
      const surface = rgba(color(second, resolve, palette, type));
      channels = [r, g, b]
        .map((channel, i) => channel + (surface[i] - channel) * third)
        .concat(a * fourth);
      break;
    }
    case "mix": {
      const other = rgba(color(second, resolve, palette, type));
      channels = [r, g, b, a].map(
        (channel, i) => channel + (other[i] - channel) * third,
      );
      break;
    }
    case "contrast": {
      const luminance = (hex) => {
        const linear = rgba(hex)
          .slice(0, 3)
          .map((channel) => {
            const value = channel / 255;
            return value <= 0.04045
              ? value / 12.92
              : ((value + 0.055) / 1.055) ** 2.4;
          });
        return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
      };
      const contrast = (hex) => {
        const levels = [
          luminance(hex),
          luminance(color(first, resolve, palette, type)),
        ];
        return (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
      };
      return contrast(palette["@text"]) >= contrast(palette["@paper"])
        ? palette["@text"]
        : palette["@paper"];
    }
    default:
      throw new Error("Unknown color recipe " + op);
  }
  if (Math.round(channels[3]) === 255) channels.pop();
  return (
    "#" +
    channels.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")
  );
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function styleProperties(style, semantic) {
  assert(object(style), "Expected token settings object");
  const order = semantic ? semanticFields : textMateFields;
  for (const [key, value] of Object.entries(style)) {
    if (key === "background") {
      assert(isHex(value), "Invalid token background " + value);
      continue;
    }
    assert(order.includes(key), "Unsupported token property " + key);
    if (key === "foreground")
      assert(isHex(value), "Invalid token foreground " + value);
    else if (key === "fontStyle")
      assert(
        typeof value === "string" && fontPattern.test(value),
        "Invalid font style " + value,
      );
    else assert(typeof value === "boolean", "Invalid " + key + " style");
  }
  return Object.fromEntries(
    order
      .filter((key) => Object.hasOwn(style, key))
      .map((key) => [key, style[key]]),
  );
}

function textMateRules(rules) {
  assert(Array.isArray(rules), "Expected inline TextMate rules");
  const known = new Set(schema.textMateScopes);
  const output = new Map();
  for (const rule of rules) {
    assert(
      Object.keys(rule).every((key) =>
        ["name", "scope", "settings"].includes(key),
      ),
      "Unknown TextMate rule property",
    );
    const selectors = Array.isArray(rule.scope)
      ? rule.scope
      : rule.scope.split(",");
    const style = styleProperties(rule.settings, false);
    for (const selector of selectors) {
      const scope = selector.trim();
      assert(
        scopePattern.test(scope) && known.has(scope),
        "Unsupported TextMate selector " + scope,
      );
      // An omitted property inherits the prior value. Empty fontStyle clears it.
      output.set(scope, { ...output.get(scope), ...style });
    }
  }
  return output;
}

function textMateStyle(rules, selector) {
  const parents = selector.split(" ");
  const leaf = parents.pop();
  const prefix = (value, scope) =>
    value === scope || value.startsWith(scope + ".");
  const applicable = [];
  for (const [key, style] of rules) {
    const context = key.split(" ");
    const target = context.pop();
    if (!prefix(leaf, target)) continue;
    let index = parents.length - 1;
    if (
      !context
        .slice()
        .reverse()
        .every((parent) => {
          while (index >= 0 && !prefix(parents[index], parent)) index--;
          return index-- >= 0;
        })
    )
      continue;
    applicable.push({ target, context, style });
  }
  applicable.sort(
    (a, b) =>
      a.target.length - b.target.length || a.context.length - b.context.length,
  );
  const inherited = new Map();
  for (const { target, context, style } of applicable) {
    const key = context.join(" ");
    const previous = inherited.get(key) ?? inherited.get("");
    inherited.set(key, {
      target,
      context,
      style: { ...previous?.style, ...style },
    });
  }
  const candidates = [...inherited.values()];
  candidates.sort((a, b) => {
    const depth = b.target.split(".").length - a.target.split(".").length;
    const count = b.context.length - a.context.length;
    if (depth || count) return depth || count;
    for (let i = a.context.length - 1; i >= 0; i--) {
      const size = b.context[i].length - a.context[i].length;
      if (size) return size;
    }
    const left = a.context.slice().reverse().join(" ");
    const right = b.context.slice().reverse().join(" ");
    return Number(left > right) - Number(left < right);
  });
  return candidates[0]?.style ?? {};
}

function orderedTextMateRules(rules) {
  const ordered = new Map(
    schema.textMateScopes.map((key) => [key, rules.get(key) ?? {}]),
  );
  for (const key of schema.textMateInheritance) {
    if (Object.keys(rules.get(key) ?? {}).length) continue;
    const original = textMateStyle(rules, key);
    const reordered = textMateStyle(ordered, key);
    if (textMateFields.some((field) => original[field] !== reordered[field]))
      ordered.set(key, original);
  }
  return Array.from(ordered, ([scope, style]) => ({
    scope,
    settings: Object.fromEntries(
      textMateFields
        .filter((key) => Object.hasOwn(style, key))
        .map((key) => [key, style[key]]),
    ),
  }));
}

function semanticRules(rules) {
  assert(object(rules), "Expected semantic token rules");
  const known = new Set(schema.semanticSelectors);
  const output = new Map();
  for (const [selector, style] of Object.entries(rules)) {
    assert(
      semanticPattern.test(selector),
      "Invalid semantic selector " + selector,
    );
    if (schema.removedSemantic.includes(selector)) continue;
    assert(known.has(selector), "Unreviewed semantic selector " + selector);
    if (typeof style === "string") {
      assert(isHex(style), "Invalid semantic foreground " + style);
      output.set(selector, style);
    } else {
      output.set(selector, styleProperties(style, true));
    }
  }
  return output;
}

function semanticStyle(rules, selector) {
  const [type, ...modifiers] = selector.split(".");
  const style = {};
  const scores = {};
  for (const [key, value] of rules) {
    const [ruleType, ...required] = key.split(".");
    if (
      (ruleType !== type && ruleType !== "*") ||
      !required.every((modifier) => modifiers.includes(modifier))
    )
      continue;
    const score = (required.length + Number(ruleType !== "*")) * 100;
    const properties =
      typeof value === "string" ? { foreground: value } : { ...value };
    if (Object.hasOwn(properties, "fontStyle")) {
      for (const flag of ["bold", "italic", "underline"]) {
        properties[flag] = properties.fontStyle.split(" ").includes(flag);
      }
      delete properties.fontStyle;
    }
    for (const [property, setting] of Object.entries(properties)) {
      if (score >= (scores[property] ?? -1)) {
        scores[property] = score;
        style[property] = setting;
      }
    }
  }
  return style;
}

function orderedSemanticRules(rules) {
  const ordered = new Map(
    schema.semanticSelectors.map((key) => [key, rules.get(key) ?? {}]),
  );
  for (const key of schema.semanticIntersections) {
    const original = semanticStyle(rules, key);
    const reordered = semanticStyle(ordered, key);
    const correction = semanticFields.filter(
      (field) =>
        original[field] !== undefined && original[field] !== reordered[field],
    );
    if (correction.length) {
      const existing = ordered.get(key);
      assert(
        object(existing) && Object.keys(existing).length === 0,
        "Cannot preserve semantic precedence for " + key,
      );
      ordered.set(
        key,
        Object.fromEntries(correction.map((field) => [field, original[field]])),
      );
    }
  }
  return Object.fromEntries(ordered);
}

function uiColors(theme, scopes) {
  const source = { ...theme.colors };
  for (const [key, value] of Object.entries(source)) {
    assert(isHex(value), "Invalid UI color " + key + " = " + value);
    if (Object.hasOwn(schema.colors, key)) continue;
    if (Object.hasOwn(uiAliases, key)) source[uiAliases[key]] ??= value;
    else assert(schema.removedUI.includes(key), "Unreviewed UI color " + key);
    delete source[key];
  }
  const text = source["editor.foreground"];
  const paper = source["editor.background"];
  assert(
    text && paper,
    "A theme needs its own editor foreground and background",
  );
  const pick = (...keys) => keys.map((key) => source[key]).find(Boolean);
  const token = (key) => scopes.get(key)?.foreground;
  const palette = {
    "@text": text,
    "@paper": paper,
    "@surface":
      pick(
        "sideBar.background",
        "editorWidget.background",
        "panel.background",
      ) ?? paper,
    "@raised":
      pick(
        "input.background",
        "tab.inactiveBackground",
        "editorWidget.background",
      ) ?? paper,
    "@muted":
      pick("editorLineNumber.foreground", "input.placeholderForeground") ??
      token("comment") ??
      text,
    "@border":
      pick("panel.border", "editorGroup.border", "input.border") ??
      pick("editorLineNumber.foreground") ??
      text,
    "@accent":
      pick(
        "focusBorder",
        "activityBarBadge.background",
        "editorCursor.foreground",
      ) ?? text,
    "@error":
      pick("editorError.foreground", "terminal.ansiRed") ??
      token("invalid") ??
      text,
    "@warning":
      pick("editorWarning.foreground", "terminal.ansiYellow") ??
      token("constant.numeric") ??
      text,
    "@info":
      pick("editorInfo.foreground", "terminal.ansiBlue", "focusBorder") ?? text,
    "@success":
      pick("editorGutter.addedBackground", "terminal.ansiGreen") ??
      token("string") ??
      text,
    "@type":
      token("entity.name.type") ??
      token("entity.name.class") ??
      pick("focusBorder") ??
      text,
    "@string": token("string") ?? text,
    "@function":
      token("entity.name.function") ?? token("support.function") ?? text,
    "@light": theme.type === "light" ? paper : text,
    "@shadow": theme.type === "light" ? text : paper,
    "@clear": color(
      ["transparent", "@paper", 0],
      () => undefined,
      { "@paper": paper },
      theme.type,
    ),
  };
  const resolved = { ...source };
  const visiting = new Set();
  const translucent = new Set(schema.translucentColors);
  function resolve(key) {
    if (Object.hasOwn(resolved, key)) return resolved[key];
    assert(
      Object.hasOwn(schema.colors, key) && !visiting.has(key),
      "Invalid or cyclic recipe for " + key,
    );
    visiting.add(key);
    let value = color(schema.colors[key], resolve, palette, theme.type);
    assert(isHex(value), "Invalid derived color for " + key);
    if (translucent.has(key) && rgba(value)[3] === 255) {
      value = color(
        ["transparent", "@value", 0.5],
        resolve,
        { "@value": value },
        theme.type,
      );
    }
    visiting.delete(key);
    resolved[key] = value;
    return value;
  }
  return Object.fromEntries(uiKeys.map((key) => [key, resolve(key)]));
}

function normalizeTheme(theme) {
  assert(
    object(theme) && object(theme.colors),
    "Expected an inline color theme",
  );
  assert(
    Object.keys(theme).every((key) =>
      [
        ...rootFields,
        "editor.semanticHighlighting.enabled",
        "editor.tokenColorCustomizations",
      ].includes(key),
    ),
    "Unexpected theme root property",
  );
  assert(
    typeof theme.name === "string" && ["light", "dark"].includes(theme.type),
    "Invalid theme name or type",
  );
  assert(
    theme.semanticHighlighting === undefined ||
      typeof theme.semanticHighlighting === "boolean",
    "Invalid semanticHighlighting flag",
  );
  const scopes = textMateRules(theme.tokenColors);
  const semantic = semanticRules(theme.semanticTokenColors);
  return {
    name: theme.name,
    type: theme.type,
    semanticHighlighting: theme.semanticHighlighting ?? false,
    colors: uiColors(theme, scopes),
    tokenColors: orderedTextMateRules(scopes),
    semanticTokenColors: orderedSemanticRules(semantic),
  };
}

function themeReferences() {
  const packageFile = path.join(root, "package.json");
  const manifest = parseJson(readText(packageFile), "package.json");
  assert.equal(
    manifest.engines.vscode,
    "^" + schema.target,
    "Review the schema when changing the editor target",
  );
  const files = fs
    .readdirSync(path.join(root, "themes"))
    .filter((name) => name.endsWith(".json"))
    .sort();
  const entries = manifest.contributes.themes;
  assert.equal(entries.length, 15, "Expected 15 theme contributions");
  const labels = new Set();
  const referenced = entries.map((entry) => {
    assert(
      /^\.\/themes\/[\w-]+\.json$/.test(entry.path),
      "Invalid theme contribution path " + entry.path,
    );
    assert(
      typeof entry.label === "string" && !labels.has(entry.label),
      "Invalid or duplicate theme label " + entry.label,
    );
    labels.add(entry.label);
    assert(
      ["vs", "vs-dark"].includes(entry.uiTheme),
      "Unexpected uiTheme " + entry.uiTheme,
    );
    return path.basename(entry.path);
  });
  assert.deepEqual(
    referenced.sort(),
    files,
    "Theme files and references must match one-to-one",
  );
  return entries;
}

function normalizedFiles() {
  return themeReferences().map((entry) => {
    const file = path.join(root, entry.path);
    const original = readText(file);
    const theme = normalizeTheme(parseJson(original, entry.path));
    assert.equal(
      theme.name,
      entry.label,
      "Theme name differs from manifest label for " + entry.path,
    );
    assert.equal(
      theme.type,
      entry.uiTheme === "vs" ? "light" : "dark",
      "Theme type differs from manifest for " + entry.path,
    );
    return {
      file,
      original,
      normalized: JSON.stringify(theme, null, 2) + "\n",
    };
  });
}

if (require.main === module) {
  try {
    const [option = "--write", ...extra] = process.argv.slice(2);
    assert(
      extra.length === 0 && ["--write", "--check"].includes(option),
      "Usage: node scripts/normalize-themes.cjs [--write|--check]",
    );
    const files = normalizedFiles();
    const changed = files.filter((file) => file.original !== file.normalized);
    if (option === "--check") {
      assert(
        changed.length === 0,
        "Themes need normalization: " +
          changed.map((file) => path.basename(file.file)).join(", "),
      );
    } else {
      for (const file of changed)
        fs.writeFileSync(file.file, file.normalized, "utf8");
    }
    console.log(
      option === "--check"
        ? "Validated " + files.length + " themes."
        : "Normalized " + changed.length + " of " + files.length + " themes.",
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  normalizeTheme,
  normalizedFiles,
  parseJson,
  schema,
  textMateRules,
  textMateStyle,
  semanticRules,
  semanticStyle,
  themeReferences,
};
