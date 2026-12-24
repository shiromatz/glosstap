# GlossTap Chrome Web Store submission draft

## Listing

**GlossTap – English Reading Assistant**

Does “bank” mean a financial institution or the edge of a river? Click a word in an English article to see what it means in that sentence, including when it forms part of a phrase.

For the whole sentence, hold the left mouse button on a word until a hint appears, then release. Choose from 40 answer languages, including plain English for a simpler version. Open a grammar explanation or bookmark the answer for later.

GlossTap is free. You need your own API key from OpenAI or Anthropic. Your provider may charge for each request. AI can make mistakes.

Turn it on for each article with the toolbar icon. A long press sends the request before you release the button. On a lookup, the sentence and up to two preceding sentences go directly to the selected provider. Your provider may charge you for a double-click, a retry or a hold cancelled after the request starts, even if you see no answer. Do not use private or sensitive documents. Your encrypted key and saved results stay in the Chrome profile with their encryption keys. CSV and Markdown exports are unencrypted. GlossTap has no developer backend, analytics or ads.

Desktop Chrome 128+ and a mouse are required. For visible text in normal web articles. PDFs, frames, editors and incognito are excluded. Read the [privacy policy](privacy.html) and [help](support.html).

[Draft descriptions for the other 37 Chrome locales](listings.md) accompany the English and Japanese listings. The interface includes Urdu, which is omitted from the 39 Chrome listing locales. Have a fluent speaker review each language before enabling it.

## Public links

[Website and examples](https://shiromatz.com/glosstap/) · [Privacy policy](https://shiromatz.com/glosstap/privacy.html) · [Support](https://shiromatz.com/glosstap/support.html) · [Practice article](https://shiromatz.com/glosstap/sample.html)

## Purpose and declarations

The single purpose is understanding written English on web pages through contextual word meanings, sentence translation, grammar help and review of saved answers.

| Permission | Why it is used |
| --- | --- |
| activeTab | Act only on the tab where the reader invokes the toolbar action. |
| scripting | Insert the packaged reader into its top document. |
| storage | Use Chrome storage for the answer language, IDs of pages enabled this session, connection status and session cost estimates. The encrypted API key and bookmarks are stored separately in IndexedDB. |
| api.openai.com, api.anthropic.com | Optional access only for the provider selected by the user. Authenticated HTTPS requests return data, never executable code. |

Declare authentication information and website content. The key authenticates requests to the chosen provider. The selected passage, up to two preceding sentences and request settings are sent directly for reading assistance. URLs, clicks and text selection are checked locally. GlossTap does not attach browsing history, page addresses or titles. The text itself can contain personal information. Review the dashboard categories for user activity, web history and personal communications against these facts before certifying. Disclose the optional hosts and confirm no remote code, advertising, analytics, sale of data or use for credit decisions. Do not promise zero collection or retention.

## Reviewer instructions

The [public examples](https://shiromatz.com/glosstap/) show prepared answers without a key. These are illustrations only. Testing the installed extension requires a provider account and may incur charges.

1. Pin GlossTap in a disposable Chrome profile. Use your own OpenAI or Anthropic test key and check its permissions and billing. Paste it into Settings and select **Agree and save key**. Deny the Chrome permission and verify that the key is not saved. Try saving again and allow access.
2. Open the [practice article](https://shiromatz.com/glosstap/sample.html) and click the toolbar icon. Click the first “bank” in the second paragraph, press Esc to dismiss the panel, then click the second “bank”. The intended meanings are a financial institution and a river’s edge. AI answers may vary. Press Esc again.
3. Hold the left mouse button on the second “bank”. A hint appears and shows a check mark when the answer arrives. Release, choose **Explain grammar**, then **Bookmark**. In **Settings → Bookmarks**, export CSV, choose **Delete all bookmarks** and cancel the confirmation. Verify that the bookmark remains.
4. Return to the article and click the toolbar icon again to turn GlossTap off. Ordinary clicks should do nothing. Remove the test key in Settings and revoke it with the provider.

## Release preparation

- Run the [development commands](../README.md#development-and-release). Inspect the generated ZIP and load its extracted contents into a fresh Chrome for Testing profile. Use the five 1280 × 800 screenshots in `output/playwright/en` or `output/playwright/ja` as candidates. The screenshots show original sample prose and simulated replies. Generate them with `GLOSSTAP_SCREENSHOTS=1` and the browser tests. The separate `output/playwright/promo.png` is the 440 × 280 promotional tile. Recheck real provider behavior before submission.
- Confirm BYOK and browser permissions with the providers. Test both OpenAI and Anthropic using a dedicated, restricted key and approved budget. Compare word, sentence, grammar, OpenAI Fast, cost and cancellation behavior with provider records.
- Check current Chrome and the minimum supported version, Windows and macOS, zoom, keyboard use, right-to-left languages, sleep and restart, permission denial and updates. Review language quality with fluent readers.
- Developer registration is complete. Verify the published URLs without signing in, the contact channel, two-step verification, trader declaration, regions, content rating and the privacy answers in the dashboard. Submit only with explicit authorization.
