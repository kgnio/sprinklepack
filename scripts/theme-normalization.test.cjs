"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const {
  normalizeTheme,
  normalizedFiles,
  parseJson,
  schema,
  semanticStyle,
  textMateRules,
  textMateStyle,
} = require("./normalize-themes.cjs");

const preserved = require("./theme-baseline.json");
const uiKeys = Object.keys(schema.colors);
const rootFields = [
  "name",
  "type",
  "semanticHighlighting",
  "colors",
  "tokenColors",
  "semanticTokenColors",
];

function inKeyOrder(value) {
  if (Array.isArray(value)) return value.map(inKeyOrder);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, inKeyOrder(value[key])]),
    );
  }
  return value;
}

function select(keys, source) {
  return Object.fromEntries(
    keys.map((key) => {
      assert(Object.hasOwn(source, key), key + " disappeared");
      return [key, source[key]];
    }),
  );
}

test("rejects invalid JSON and duplicate properties including escaped names", () => {
  assert.throws(
    () => parseJson('{"colors":{"a":"#fff","\\u0061":"#000"}}', "test"),
    /Duplicate JSON property "a"/,
  );
  assert.throws(() => parseJson('{"colors":{},}', "test"), /test:/);
  assert.throws(
    () => parseJson('{"x":[{"z":0,"z":1}]}', "test"),
    /Duplicate JSON property "z"/,
  );
  const valid = '{"a":[{"x":"a:b,\\\"c"},{"x":1}]}';
  assert.deepEqual(parseJson(valid, "test"), JSON.parse(valid));
});

test("schema inventories are complete, unique and ordered", () => {
  assert.equal(schema.target, "1.60.0");
  assert.equal(uiKeys.length - schema.newerColors.length, 556);
  assert.equal(schema.newerColors.length, 7);
  for (const list of [
    uiKeys,
    schema.textMateScopes,
    schema.semanticSelectors,
  ]) {
    assert.deepEqual(list, [...new Set(list)].sort());
  }
  for (const key of [...schema.newerColors, ...schema.translucentColors])
    assert(uiKeys.includes(key), key);
  for (const key of schema.textMateInheritance)
    assert(schema.textMateScopes.includes(key), key);
  for (const key of schema.semanticIntersections)
    assert(schema.semanticSelectors.includes(key), key);
  for (const key of schema.removedUI) assert(!uiKeys.includes(key), key);
  for (const key of schema.removedSemantic)
    assert(!schema.semanticSelectors.includes(key), key);
});

for (const { file, original, normalized } of normalizedFiles()) {
  const fileName = path.basename(file);
  test(
    fileName + " has the canonical format and preserves its authored styles",
    () => {
      const theme = parseJson(original, fileName);
      const baseline = preserved[fileName];
      assert(baseline, "Expected a Stage 1 baseline");
      assert.equal(theme.name, baseline.name);
      assert.equal(theme.type, baseline.type);
      assert.equal(theme.semanticHighlighting, baseline.semanticHighlighting);
      assert.deepEqual(Object.keys(theme), rootFields);
      assert.deepEqual(Object.keys(theme.colors), uiKeys);
      assert.deepEqual(
        theme.tokenColors.map((rule) => rule.scope),
        schema.textMateScopes,
      );
      assert.deepEqual(
        Object.keys(theme.semanticTokenColors),
        schema.semanticSelectors,
      );
      assert.equal(
        original,
        normalized,
        "UTF-8, LF, two spaces and deterministic rules",
      );
      assert.deepEqual(fs.readFileSync(file), Buffer.from(normalized, "utf8"));
      assert.deepEqual(normalizeTheme(normalizeTheme(theme)), theme);
      for (const key of schema.translucentColors.filter(
        (key) => !baseline.colors.includes(key),
      )) {
        assert.match(
          theme.colors[key],
          /^#[\da-f]{6}(?!ff$)[\da-f]{2}$/i,
          key + " needs a translucent generated value",
        );
      }

      const actual = [
        select(baseline.colors, theme.colors),
        select(
          baseline.textMate,
          Object.fromEntries(
            theme.tokenColors.map((rule) => [rule.scope, rule.settings]),
          ),
        ),
        select(baseline.semantic, theme.semanticTokenColors),
      ];
      const hash = createHash("sha256")
        .update(JSON.stringify(inKeyOrder(actual)))
        .digest("hex");
      assert.equal(
        hash,
        baseline.hash,
        "Existing UI colors and effective authored token styles",
      );
    },
  );
}

function seed(overrides = {}) {
  return {
    name: "Fixture",
    type: "dark",
    colors: {
      "editor.background": "#123",
      "editor.foreground": "#fed",
      focusBorder: "#567",
    },
    tokenColors: [],
    semanticTokenColors: {},
    ...overrides,
  };
}

test("rejects unreviewed identifiers, malformed colors and invalid semantic syntax", () => {
  const theme = seed();
  theme.colors["unsupported.background"] = "#aabbcc";
  assert.throws(() => normalizeTheme(theme), /Unreviewed UI color/);
  delete theme.colors["unsupported.background"];
  theme.colors["editor.background"] = "#xyz";
  assert.throws(() => normalizeTheme(theme), /Invalid UI color/);
  theme.colors["editor.background"] = "#123";
  theme.semanticTokenColors["property:"] = "#fff";
  assert.throws(() => normalizeTheme(theme), /Invalid semantic selector/);
  delete theme.semanticTokenColors["property:"];
  theme.tokenColors = [
    { scope: "variable", settings: { foreground: "#12345" } },
  ];
  assert.throws(() => normalizeTheme(theme), /Invalid token foreground/);
});

test("maps original aliases, derives colors from the same palette and preserves fallback behavior", () => {
  const theme = seed({ "editor.semanticHighlighting.enabled": true });
  theme.colors["notification.foreground"] = "#ABCDEF";
  theme.colors["editorSymbolHighlightBackground"] = "#4567";
  theme.colors["editorActiveLineNumber.foreground"] = "#789";
  const result = normalizeTheme(theme);
  assert.equal(result.colors["notifications.foreground"], "#ABCDEF");
  assert.equal(result.colors["editor.symbolHighlightBackground"], "#4567");
  assert.equal(result.colors["editorLineNumber.activeForeground"], "#789");
  assert.equal(result.colors["editorStickyScroll.background"], "#123");
  assert.equal(result.colors["editor.selectionForeground"], "#11223300");
  assert.equal(result.semanticHighlighting, false);
  assert.equal(
    normalizeTheme(seed({ semanticHighlighting: true })).semanticHighlighting,
    true,
  );
});

test("preserves per-property TextMate overwrites and nested parent precedence", () => {
  const original = seed({
    tokenColors: [
      {
        scope: "keyword, variable",
        settings: { foreground: "#aabbcc", fontStyle: "italic" },
      },
      { scope: ["keyword"], settings: { foreground: "#fed" } },
      { scope: ["variable"], settings: { fontStyle: "" } },
      {
        scope: ["meta.decorator punctuation"],
        settings: { foreground: "#567" },
      },
      { scope: "punctuation", settings: { foreground: "#eee" } },
      { scope: "punctuation.definition.tag", settings: { foreground: "#ddd" } },
    ],
  });
  const normalized = normalizeTheme(original);
  const rules = textMateRules(normalized.tokenColors);
  assert.deepEqual(rules.get("keyword"), {
    foreground: "#fed",
    fontStyle: "italic",
  });
  assert.deepEqual(rules.get("variable"), {
    foreground: "#aabbcc",
    fontStyle: "",
  });
  assert.deepEqual(rules.get("comment"), {});
  const before = textMateRules(original.tokenColors);
  for (const probe of [
    "meta.decorator punctuation.definition.parameters",
    "meta.decorator punctuation.definition.tag",
    "meta.return-type meta.decorator punctuation.definition.parameters",
    "meta.decorator meta.return-type punctuation.definition.parameters",
  ]) {
    assert.deepEqual(
      textMateStyle(rules, probe),
      textMateStyle(before, probe),
      probe,
    );
  }
});

test("preserves semantic ties without inventing font settings for absent rules", () => {
  const original = seed({
    semanticTokenColors: {
      "variable.readonly": "#123",
      "variable.defaultLibrary": { foreground: "#abc", fontStyle: "italic" },
      "ui.input.placeholder": "#fff",
    },
  });
  const normalized = normalizeTheme(original);
  const rules = normalized.semanticTokenColors;
  assert.deepEqual(rules["variable.defaultLibrary.readonly"], {
    foreground: "#abc",
  });
  assert.deepEqual(rules.comment, {});
  assert(!Object.hasOwn(rules, "ui.input.placeholder"));
  const previous = new Map(Object.entries(original.semanticTokenColors));
  const current = new Map(Object.entries(rules));
  assert.deepEqual(
    semanticStyle(previous, "variable.defaultLibrary.readonly"),
    semanticStyle(current, "variable.defaultLibrary.readonly"),
  );
});
