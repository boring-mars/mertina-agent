/**
 * Syntax highlighting with Shiki, loaded the first time a code block needs it.
 *
 * Only the JavaScript regex engine is used: the WebAssembly engine would need
 * `'wasm-unsafe-eval'`, which the Gateway's Content-Security-Policy does not allow.
 * Languages load one by one, on demand.
 */

import type { HighlighterCore, ThemedToken } from "shiki/core";

type LanguageModule = () => Promise<{ default: unknown }>;

const LANGUAGES: Readonly<Record<string, LanguageModule>> = {
  bash: () => import("shiki/langs/bash.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
};

const ALIASES: Readonly<Record<string, string>> = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  yml: "yaml",
  md: "markdown",
  "c++": "cpp",
  rs: "rust",
  golang: "go",
};

export function languageOf(name: string | undefined): string | null {
  if (name === undefined) {
    return null;
  }
  const key = name.toLowerCase();
  const language = ALIASES[key] ?? key;
  return language in LANGUAGES ? language : null;
}

let highlighter: Promise<HighlighterCore> | null = null;
const loaded = new Map<string, Promise<void>>();

function core(): Promise<HighlighterCore> {
  highlighter ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }, light, dark] =
      await Promise.all([
        import("shiki/core"),
        import("shiki/engine/javascript"),
        import("shiki/themes/github-light.mjs"),
        import("shiki/themes/github-dark.mjs"),
      ]);
    return createHighlighterCore({
      themes: [light.default, dark.default],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  })();
  return highlighter;
}

/**
 * Tokens for `code` with both themes' colours, as `--shiki-light` and `--shiki-dark`
 * custom properties; CSS picks one. `null` for a language that is not supported.
 */
export async function highlight(code: string, language: string): Promise<ThemedToken[][] | null> {
  const load = LANGUAGES[language];
  if (load === undefined) {
    return null;
  }
  const instance = await core();
  let ready = loaded.get(language);
  if (ready === undefined) {
    ready = load().then(async (module) => {
      await instance.loadLanguage(module.default as Parameters<HighlighterCore["loadLanguage"]>[0]);
    });
    loaded.set(language, ready);
  }
  await ready;
  return instance.codeToTokens(code, {
    lang: language,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  }).tokens;
}
