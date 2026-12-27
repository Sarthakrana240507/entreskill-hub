import nextVitals from "eslint-config-next/core-web-vitals";

// Next.js's recommended rules plus the Core Web Vitals set (the rule set `next lint` used before Next 16).
const eslintConfig = [
  ...nextVitals,
  {
    rules: {
      // New in the React Compiler lint set. It objects to loading data inside an effect, which is how every page
      // here fetches (an effect starts the request and sets state when it answers). That is a style and performance
      // suggestion, not a correctness rule, and moving every page to another data pattern is a separate change.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
];

export default eslintConfig;
