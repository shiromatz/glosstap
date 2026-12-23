# GlossTap for Chrome

[日本語](README.ja.md)

Read English articles in desktop Chrome. Click a word for its meaning in context, then open a translation and a short grammar explanation without leaving the article.

GlossTap is free. **Bring your own OpenAI, Anthropic or Google Gemini API key.** The selected provider may charge for API use. Review its fees and the risks of storing a key in your browser before using this local build.

## Load the extension

Use Node.js 24 and npm to build from source. If you already have the built folder, start at step 2.

1. Run these commands in the project directory.

   ```sh
   npm ci
   npm run build
   ```

2. Open `chrome://extensions` in desktop Chrome 128 or later. Turn on **Developer mode**, choose **Load unpacked**, and select `dist/chrome`. Keep this folder in place.
3. Pin GlossTap to the toolbar. Click its icon to open Settings. Read the notices and paste your API key. Confirm the provider and model, then choose **Save key**. Allow Chrome to connect to the selected API when prompted. Saving a key does not call the API.
4. Return to an English article and click the icon again. The **ON** badge indicates that reading assistance is active for this document.

After rebuilding, reload the extension on `chrome://extensions` and refresh the article.

## Read an article

| Action | Result |
| --- | --- |
| Click a word | Get one short meaning for that occurrence. For an idiom or phrasal verb, the panel also shows the expression and its meaning. |
| Hold the left mouse button on a word for at least 0.6 seconds and release, or choose **Translate sentence** | Read the original sentence above its translation. With English as the answer language, you get a simpler English version and the button reads **Rephrase in plain English**. |
| Choose **Explain grammar** | Keep the original and translation in the panel and add a short explanation of the main subject and verb where present and one or two key constructions. If this fails, retry just the explanation. |
| Choose **Bookmark** | Save the current result with its original sentence. |
| Press Esc, click × or click outside the panel | Close the panel. The dismissing click does not start another lookup. |
| Click the toolbar icon again | Disable GlossTap for this document. |

For example, in “She withdrew cash from the **bank** and sat on the river **bank**,” clicking the first *bank* might give “financial institution” and clicking the second might give “river’s edge.”

The word you clicked stays highlighted while the panel is open. For a sentence, the panel widens to fit your screen and uses the space above, below or beside the sentence. On wide screens with limited vertical space, the grammar explanation appears alongside the original and translation.

If the sentence fills the screen, the panel may cover part of it. You can still read the full original in the panel and scroll there without moving the article.

A short click starts the lookup immediately. If the answer is ready within 300 ms, the panel opens at 300 ms. Between 300 and 500 ms, it opens as soon as the answer arrives. If you’re still waiting at 500 ms, the panel shows a spinner until the answer arrives.

If you click a different word before the panel opens, GlossTap switches to that word immediately. Your provider may charge for both requests if both were sent.

Double-click a word to select it as usual. If you press the mouse button again on the same word within 500 ms, the panel stays hidden or closes. Your provider may charge for the first click.

A long click sends just the sentence request when you release the button. Moving the pointer more than three pixels while pressing, dragging, selecting text or holding Shift cancels the gesture. Common words such as *the* and *is* only respond to a long click.

After a double-click, GlossTap keeps just that word’s lookup in memory until your next word lookup. Click the same occurrence again to use its answer or wait for the request already in progress. The sentence, preceding context, answer language, provider key and model must still match. The result is reused once. Errors are never saved. A different word lookup, leaving the page or turning GlossTap off clears the saved lookup.

Other lookups, sentence translations, grammar explanations and retries each make a new API request. Closing the panel cannot undo a charge for a request already sent.

## API providers, models and costs

Open **Settings** from the panel or the extension's options. Settings, instructions, bookmarks, the reading panel and error messages automatically follow Chrome’s display language. GlossTap includes the same 40 language options for its interface as for answers, including both Chinese scripts and the Brazilian and European variants of Portuguese. If there is no matching translation, the interface uses English. The translations are bundled with the extension and require no API key or network calls.

**Answer language** follows Chrome by default. Changing this setting affects the answers you receive and leaves the interface language unchanged. For example, with Chrome in Spanish you can read the instructions in Spanish and get explanations in Japanese.

GlossTap stores **one API key** in this Chrome profile. When you paste a key, GlossTap recognizes common prefixes locally and fills in the provider and its lightweight default model. Check both fields before saving. This step does not verify whether the key works. If the format is unfamiliar, choose **API provider** manually. A clear mismatch between the key and provider blocks saving.

To switch providers or replace a key, choose **Change** and paste the new key. You can edit the suggested model before saving. The current key and model stay active until saving succeeds. **Cancel** or a denied permission leaves them unchanged. A new key starts with Fast off. Choose **Allow API access** to restore a revoked permission.

If an earlier version stored one key, GlossTap keeps it and its model. If it stored multiple keys, select one in Settings and confirm **Keep only this key** before your next lookup. The other keys are removed from this profile. This does not revoke them with their providers or delete bookmarks.

Each provider has a lightweight default model.

| Provider | Model ID | Required interface |
| --- | --- | --- |
| OpenAI | [`gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna) | [Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses) |
| Anthropic | [`claude-haiku-5-5`](https://platform.claude.com/docs/en/models/overview) | [Messages](https://platform.claude.com/docs/en/api/messages/create) |
| Google Gemini | [`gemini-3.5-flash-lite`](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) | [Interactions](https://aistudio.google.com/api-reference/interactions-api) |

Enter a compatible text model's ID in **Model ID** and choose **Apply**. Use the bare ID without a URL or `models/` prefix. The model must support structured JSON output on that interface. Choose **Restore default** to undo the change. Changing settings sends no API request. [Fast](https://developers.openai.com/api/docs/guides/fast-mode) is optional for the OpenAI default model and costs twice its standard API price.

**API costs this session** estimates USD charges for the selected provider's default model using published rates before free allowances and discounts. When a custom model is active, **No estimate available** appears above any previous default-model charges. **Requests with unknown costs** shows the number of requests excluded from the estimate, including requests to custom models. Changing or removing the key resets the estimate. Restarting Chrome or reloading the extension resets all totals. Check your provider's account for actual charges.

## Save and export bookmarks

Select **Bookmark** in a result panel to save the original sentence, answer language, time and displayed answer. A word entry includes its phrase and meaning when available. A grammar entry includes both the translation and explanation. Bookmarks exclude the page URL, title and preceding context.

Open **Settings → Bookmarks** to expand an entry, delete it or export the entire collection as UTF-8 **CSV** or **Markdown**. Saving, reading and exporting bookmarks use no API calls. Bookmarks remain in this Chrome profile across restarts and key changes. Bookmarks and exported files contain plain text. Protect the files and export before removing the extension if you want to keep your entries.

## Supported pages

Use normal HTTP or HTTPS articles with visible English paragraphs, headings or list items. GlossTap skips blocks marked with another language in HTML. Reloading or changing articles requires reactivation. Sites that replace text dynamically can make article boundaries ambiguous. Use the icon to turn off GlossTap before navigating sensitive content. PDFs, embedded frames, images, video captions, e-books, controls, editable text and code blocks are outside the supported scope.

## Privacy and key safety

- Activation sends no article text. A lookup sends the target sentence and up to two preceding sentences directly to the selected API. Context is limited to 4,096 UTF-8 bytes and the total to 16,384 bytes. An oversized target sentence is skipped. GlossTap does not add the page address, title or browsing history. There is no developer server or analytics.
- Avoid private messages and confidential documents. Data handling depends on the provider and plan. GlossTap sets `store: false` for OpenAI and Gemini. Providers may still keep logs.
- The extension stores the encrypted API key with its non-exportable encryption key in this Chrome profile. The key and bookmarks do not sync. [OpenAI advises against keeping API keys in browsers](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety). Local encryption cannot prevent a compromised device or malicious extension update from using a key.
- Use **Change** or **Delete** in Settings to replace or remove the saved key. Local deletion does not revoke the key with the provider. Revoke it there if you suspect exposure.
