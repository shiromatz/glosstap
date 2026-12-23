# GlossTap Chrome Web Store submission draft

## Listing

**GlossTap – English Reading Assistant**

Read an English article at your own pace. Click a word for a short meaning in context, including relevant idioms. Hold the left mouse button on a word. After 0.6 seconds, the sentence request starts and a hint appears. You can release the button as soon as the hint appears. The panel opens and shows a translation or a simpler English version as soon as it’s ready. Ask for a short grammar note. Choose from 40 answer languages.

GlossTap is free. You need your own API key from OpenAI, Anthropic or Google Gemini. Your provider may charge for each request. AI can make mistakes.

If you choose Gemini, you must be at least 18. The Gemini API is for developers building with Google AI models for professional or business purposes. Use it only in [supported countries and regions](https://aistudio.google.com/docs/available-regions). In the European Economic Area (EEA), the UK and Switzerland, your Google Cloud project must be linked to an active billing account. On unpaid Gemini API services, Google uses the text you send and the responses to improve its products and train AI models. Google’s reviewers may read both. Read the [Gemini API terms](https://aistudio.google.com/docs/terms) before you choose a provider.

Choose which pages to enable. On a lookup, the sentence and up to two preceding sentences go directly to the selected provider. Your provider may charge you for a double-click, a retry or a hold cancelled after the request starts, even if you see no answer. Do not use private or sensitive documents. Your encrypted key and saved results stay in the Chrome profile with their encryption keys. CSV and Markdown exports are unencrypted. GlossTap has no developer backend, analytics or ads.

Desktop Chrome 128+ and a mouse are required. For visible text in normal web articles. PDFs, frames, editors and incognito are excluded. Read the [privacy policy](privacy.html) and [help](support.html).

## Purpose and declarations

The single purpose is understanding written English on web pages through contextual word meanings, sentence translation, grammar help and review of saved answers.

| Permission | Why it is used |
| --- | --- |
| activeTab | Act only on the tab where the reader invokes the toolbar action. |
| scripting | Insert the packaged reader into its top document. |
| storage | Use Chrome storage for the answer language, active pages, connection status and session cost estimates. The encrypted API key and bookmarks are stored separately in IndexedDB. |
| api.openai.com, api.anthropic.com, generativelanguage.googleapis.com | Optional access only for the provider selected by the user. Authenticated HTTPS requests return data, never executable code. |

Declare authentication information and website content. Explain local click, selection, page-address and document checks. Compare the dashboard definitions for user activity, web history and possible personal communications against the actual flow. Check each provider's retention, human review and training terms before attesting to Limited Use. Do not claim zero collection or zero retention.

## Reviewer instructions

1. Pin the extension. Check Settings before entering any key. Use your own eligible test project and review billing. No shared key or reviewer bypass exists. Decline the permission prompt and confirm that the key is not saved. To try the reading features, save the key again and allow access to the chosen provider.
2. Open [example.com](https://example.com/) or another web page with English text. Click the toolbar icon to enable this page. Click “domain” in the paragraph and wait for a short answer.
3. Hold the left mouse button on a word. Check that a hint appears after 0.6 seconds and changes to a check mark with release instructions when the answer arrives. Release the button to see the answer and choose **Explain grammar**. Save a bookmark, export it, cancel deletion and confirm that it remains. Delete all only in the disposable test profile.
4. Disable the page or reload it. Further ordinary clicks should perform no lookup. Change or remove the test key in Settings and revoke it separately.

## Release preparation

- Run the [development commands](../README.md#development-and-release). Inspect the generated ZIP and load its extracted contents into a fresh Chrome for Testing profile. Use the five 1280 × 800 captures in `output/playwright/en` as candidates. They show original sample prose and simulated replies. Generate with `GLOSSTAP_SCREENSHOTS=1` and the browser tests. Recheck real provider behavior before submission.
- Confirm BYOK and browser permissions with the providers. Verify age, professional use, supported regions and how Google handles data on unpaid services before offering Gemini. Test each eligible provider using a dedicated, restricted key and approved budget. Compare word, sentence, grammar, Fast, cost and cancellation behavior with provider records.
- Check current Chrome and the minimum supported version, Windows and macOS, zoom, keyboard use, right-to-left languages, sleep and restart, permission denial and updates. Review language quality with fluent readers.
- Publish the bilingual privacy and support pages at accessible URLs before submission. Verify support contact, developer registration, two-step verification and trader declaration. Check the market selection, content rating and dashboard disclosures. Submit only with explicit authorization.
