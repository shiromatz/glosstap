# GlossTap for Chrome

[日本語](README.ja.md)

Read English articles in desktop Chrome. Click a word for its meaning in context, then open a translation and a short grammar explanation without leaving the article.

GlossTap is free. **Bring your own OpenAI, Anthropic or Google Gemini API key.** The selected provider may charge for API use. This preview is designed for people who manage their own API accounts. AI can make mistakes. Read the [privacy policy](docs/privacy.html) and [Help](docs/support.html) before you save a key. GlossTap has no developer backend, analytics or ads.

**If you choose Gemini**, you must be 18 or older. The Gemini API is for developers building with Google AI models for professional or business purposes. It is not for consumer use.

- Check [Google’s list of supported countries and regions](https://aistudio.google.com/docs/available-regions). In the European Economic Area (EEA), the UK and Switzerland, use an API key from a Google Cloud project linked to an active billing account.
- On unpaid Gemini API services, Google uses the text you send and its responses to improve its products and train AI models. Google’s reviewers may read both. Read the [Gemini API terms](https://aistudio.google.com/docs/terms) before confirming that you meet the requirements.

## Load the extension

Use Node.js 24 and npm to build from source. If you already have the built folder, start at step 2.

1. Run these commands in the project directory.

   ```sh
   npm ci
   npm run build
   ```

2. Open `chrome://extensions` in desktop Chrome 128 or later. Turn on **Developer mode**, choose **Load unpacked**, and select `dist/chrome`. Keep this folder in place.
3. Pin GlossTap to the toolbar. Click its icon to open Settings. Read the notices and paste your API key. Check the provider and model. For Gemini, read the conditions and check the box if you meet them. Choose **Agree and save key**. Allow Chrome to connect to the selected API when prompted. Saving a key does not call the API. The first successful answer confirms connectivity for the current session. If you saved a key before this update, you’ll need to accept the revised notice once.
4. Return to an English article and click the icon again. The **ON** badge indicates that reading assistance is active for this document.

After rebuilding, reload GlossTap on `chrome://extensions`, reopen Settings and refresh any pages where you use GlossTap. If Settings still reports a version mismatch, quit Chrome completely and restart it. If asked for consent again for a saved key, review the notices and choose **I agree to the above**. See [Help](docs/support.html) if GlossTap couldn’t read or save local data.

## Read an article

| Action | Result |
| --- | --- |
| Click a word | Get one short meaning for that occurrence. For an idiom or phrasal verb, the panel also shows the expression and its meaning. |
| Hold the left mouse button on a word until a hint appears, then release. You can also choose **Translate sentence** | Read the original sentence above its translation. With English as the answer language, you get a simpler English version and the button reads **Rephrase in plain English**. |
| Choose **Explain grammar** | Keep the original and translation in the panel and add a short explanation of the main subject and verb where present and one or two key constructions. If this fails, retry just the explanation. |
| Choose **Bookmark** | Save the current result with its original sentence. |
| Press Tab while reading a result | Move keyboard focus to the panel. |
| Press Esc, click × or click outside the panel | Close the panel. The dismissing click does not start another lookup. |
| Click the toolbar icon again | Disable GlossTap for this document. |

For example, in “She withdrew cash from the **bank** and sat on the river **bank**,” clicking the first *bank* might give “financial institution” and clicking the second might give “river’s edge.”

The word you clicked stays highlighted while the panel is open. For a sentence, the panel widens to fit your screen and uses the space above, below or beside the sentence. On wide screens with limited vertical space, the grammar explanation appears alongside the original and translation.

If the sentence fills the screen, the panel may cover part of it. You can still read the full original in the panel and scroll there without moving the article.

A short click starts the lookup immediately. If the answer is ready within 300 ms, the panel opens at 300 ms. Between 300 and 500 ms, it opens as soon as the answer arrives. If you’re still waiting at 500 ms, the panel shows a spinner until the answer arrives.

If you click a different word before the panel opens, GlossTap switches to that word immediately. Your provider may charge for both requests if both were sent.

Double-click a word to select it as usual. If you press the mouse button again on the same word within 500 ms, the panel stays hidden or closes. Your provider may charge for the first click.

If you hold the left mouse button on a word for 0.6 seconds, GlossTap starts a single sentence request and shows **Translating sentence…** next to the pointer. You can release the button right away. The panel opens with the answer or a spinner while you wait. If the request fails, the panel shows an error. If the answer arrives while you’re still holding the button, the hint changes to **✓ Release to see translation**. For answers in English, the hints are **Rephrasing…** and **✓ Release to see result**. This also works on common words such as *the* and *is*, which a short click skips.

To cancel while holding, press Esc or move the pointer more than three pixels. Dragging, selecting text or pressing Shift also cancels the gesture. If you cancel before 0.6 seconds, no sentence request is sent. Once the request starts, your provider may charge you even if you cancel before releasing the button.

After a double-click, GlossTap keeps just that word’s lookup in memory until your next word lookup. Click the same occurrence again to use its answer or wait for the request already in progress. The sentence, preceding context, answer language, provider key and model must still match. The result is reused once. Errors are never saved. A different word lookup, leaving the page or turning GlossTap off clears the saved lookup.

Other lookups, sentence translations, grammar explanations and retries each make a new API request. Closing the panel cannot undo a charge for a request already sent.

## API providers, models and costs

Open **Settings** from the panel or the extension's options. Settings, instructions, bookmarks, the reading panel and error messages automatically follow Chrome’s display language. GlossTap includes the same 40 language options for its interface as for answers, including both Chinese scripts and the Brazilian and European variants of Portuguese. If there is no matching translation, the interface uses English. The translations are bundled with the extension and require no API key or network calls.

**Answer language** follows Chrome by default. Changing this setting affects the answers you receive and leaves the interface language unchanged. For example, with Chrome in Spanish you can read the instructions in Spanish and get explanations in Japanese.

GlossTap stores **one API key** in this Chrome profile. When you paste a key, GlossTap recognizes common prefixes locally and fills in the provider and its lightweight default model. Check both fields before saving. This step does not verify whether the key works. If the format is unfamiliar, choose **API provider** manually. A clear mismatch between the key and provider blocks saving.

To switch providers or replace a key, choose **Change** and paste the new key. You can edit the suggested model before saving. The current key and model stay active until saving succeeds. **Cancel** or a denied permission leaves them unchanged. Changing the model or saving a new key turns Fast off. Replacing or deleting a key turns off all active pages. GlossTap requests access to the chosen provider when needed and releases unused API permissions. Choose **Allow API access** to restore a revoked permission.

If an earlier version stored one key, GlossTap keeps it and its model. If it stored multiple keys, select one in Settings and confirm **Keep only this key** before your next lookup. The other keys are removed from this profile. This does not revoke them with their providers or delete bookmarks.

Each provider has a lightweight default model.

| Provider | Model ID | Required interface |
| --- | --- | --- |
| OpenAI | [`gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna) | [Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses) |
| Anthropic | [`claude-haiku-5-5`](https://platform.claude.com/docs/en/models/overview) | [Messages](https://platform.claude.com/docs/en/api/messages/create) |
| Google Gemini | [`gemini-3.5-flash-lite`](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) | [Interactions](https://aistudio.google.com/api-reference/interactions-api) |

Enter a compatible text model's ID in **Model ID** and choose **Apply**. Use the bare ID without a URL or `models/` prefix. The model must support structured JSON output on that interface. Choose **Restore default** to undo the change. Changing settings sends no API request. [Fast](https://developers.openai.com/api/docs/guides/fast-mode) is optional for the OpenAI default model and costs twice its standard API price.

**API costs this session** estimates USD charges for the selected provider's default model using published rates before free allowances and discounts. When a custom model is active, **No estimate available** appears above any previous default-model charges. **Requests with unknown costs** shows the number of requests excluded from the estimate, including requests to custom models. Replacing or deleting your key, restarting Chrome or reloading the extension resets both the estimate and the count of requests with unknown costs. Check your provider's account for actual charges.

## Save and export bookmarks

Select **Bookmark** in a result panel to save the original sentence, answer language, time and displayed answer. A word entry includes its phrase and meaning when available. A grammar entry includes both the translation and explanation. Bookmarks exclude the page URL, title and preceding context.

Open **Settings → Bookmarks** to expand an entry, delete it or export the entire collection as UTF-8 **CSV** or **Markdown**. Saving, reading and exporting bookmarks use no API calls. Bookmarks remain in this Chrome profile across restarts and key changes. Bookmark contents are encrypted locally with a separate key. The extension upgrades earlier plaintext entries in place. The encryption keys for your API key and bookmarks stay in the same Chrome profile as the encrypted data. Exported files are unencrypted.

After 1,000 entries GlossTap suggests exporting and deleting all bookmarks. Entry 2,000 is saved. Further saves are declined until there is room. Existing entries are never automatically removed. **Delete all bookmarks** requires confirmation. If the list changes during confirmation, review it again. Export first if needed. Removal cannot be undone. If you switch from an unpacked extension to the store version, they may use separate storage. Export the bookmarks you want to keep before switching.

## Supported pages

Use normal HTTP or HTTPS articles with visible English paragraphs, headings or list items. An English passage may be recognized in a page with a different interface language. An explicit non-English block is skipped. Reloading, a URL change (including a fragment) or a detected article change requires reactivation. Incognito is disabled. Sites that replace text dynamically can make article boundaries ambiguous. Use the icon to turn off GlossTap before navigating sensitive content. PDFs, embedded frames, images, video captions, e-books, controls, editable text and code blocks are outside the supported scope.

## Privacy and key safety

- Activation sends no article text. A lookup sends the target sentence and up to two preceding sentences directly to the selected API. Context is limited to 4,096 UTF-8 bytes and the total to 16,384 bytes. An oversized target sentence is skipped. GlossTap does not add the page address, title or browsing history. There is no developer server or analytics.
- Avoid private messages and confidential documents. Data handling depends on the provider and plan. GlossTap sets `store: false` for OpenAI and Gemini. Providers may still keep logs.
- The extension stores the encrypted API key with its non-exportable encryption key in this Chrome profile. The key and bookmarks do not sync. [OpenAI advises against keeping API keys in browsers](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety). Local encryption cannot prevent a compromised device or malicious extension update from using a key.
- Use **Change** or **Delete** in Settings to replace or remove the saved key. Local deletion does not revoke the key with the provider. Revoke it there if you suspect exposure. Use a dedicated, narrowly scoped key. Avoid administrator credentials.

## Development and release

Run `npm test` for the core tests. After building, set `CHROME_PATH` to a Chrome for Testing executable and run `npm run test:browser`. Set `GLOSSTAP_TEST_DIR` to a disposable directory for test profiles. Browser tests simulate provider replies and never use a real key. Run `npm run package` for a new ZIP built from the package version and bundled files. Set `GLOSSTAP_TEST_PACKAGE=1` for `npm run test:browser` to test the extracted ZIP. Set `GLOSSTAP_SCREENSHOTS=1` to also capture the English and Japanese listings. See [release notes](CHANGELOG.md), [security reporting](SECURITY.md) and the [store submission draft](docs/store.md).
