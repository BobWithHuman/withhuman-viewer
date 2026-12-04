// Korean or English from the first launch on, through Langflow's own i18n (react-i18next,
// src/i18n.ts): Langflow's `ko.json` / `en.json` with WithHuman's overrides on top (./ko.ts:
// short nouns in place of sentences, Langflow's name taken out), registered before Langflow's
// entry asks for a language. The language is the app's (./lang.ts).

import { registerBundles } from "./lang";

// An override of "" drops a description line: Langflow sets `returnEmptyString: false`, which
// would fall back to English and then to the key itself.
registerBundles();
