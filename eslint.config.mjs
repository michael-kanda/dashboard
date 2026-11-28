import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Bewusst ungenutzte Parameter und Variablen mit _ kennzeichnen, z. B. das
      // request-Argument eines Route-Handlers, das früher (Next 14) die statische
      // Optimierung verhindert und deshalb stehen bleiben soll.
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      // Altbestand: ca. 180 Vorkommen. Als Warnung gefuehrt, damit `npm run lint`
      // gruen ist; --max-warnings in package.json verhindert neue Vorkommen.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    // Anwendungscode: Ablauf- und Info-Ausgaben laufen ueber src/lib/logger.ts
    // (mit Log-Level). console.warn/console.error bleiben erlaubt. CLI-Skripte
    // unter scripts/ schreiben weiter direkt auf die Konsole.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
