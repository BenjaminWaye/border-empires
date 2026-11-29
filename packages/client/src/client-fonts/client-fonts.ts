// The game's fonts, bundled and served from our own origin rather than from
// Google Fonts, so a visitor's browser never contacts Google for them
// (docs/legal-drafts/ai-review-2026-11-28.md section 7, item 12). Only the
// weights the theme uses (client-steampunk-theme-style.css), and only the
// Latin and Latin Extended subsets the game's text is written in, so the
// bundle and the native apps carry no Cyrillic, Greek or Vietnamese files.
import "@fontsource/cinzel/latin-500.css";
import "@fontsource/cinzel/latin-ext-500.css";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/cinzel/latin-ext-600.css";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/cinzel/latin-ext-700.css";
import "@fontsource/cinzel-decorative/latin-700.css";
import "@fontsource/cinzel-decorative/latin-ext-700.css";
import "@fontsource/spectral/latin-400.css";
import "@fontsource/spectral/latin-ext-400.css";
import "@fontsource/spectral/latin-500.css";
import "@fontsource/spectral/latin-ext-500.css";
import "@fontsource/spectral/latin-600.css";
import "@fontsource/spectral/latin-ext-600.css";
// The discovery tip sets Spectral bold; without this weight the browser fakes it.
import "@fontsource/spectral/latin-700.css";
import "@fontsource/spectral/latin-ext-700.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-ext-400.css";
import "@fontsource/space-mono/latin-700.css";
import "@fontsource/space-mono/latin-ext-700.css";
