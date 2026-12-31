# History and data

[← README](../../README.en.md) · [Installation](../../README.en.md#installation) · [How it works](how-it-works.md) · **History and data** · [Settings](settings.md) · [Türkçe](../gecmis-ve-veriler.md)

## The history window

It opens when you click the extension's icon in the toolbar. There you can:

- search for a channel or title,
- see how much you've watched from the progress bars,
- delete entries one by one or all at once.

If you click a VOD that is already open in a tab, you go to that tab.

## Export and import

- **Export** downloads your history as a JSON file.
- **Import** opens a separate tab, because the extension's window closes when a file picker opens. Entries are checked, and invalid ones are skipped.

## Where your data is kept

Your data stays in your browser (`chrome.storage.local`) and is sent nowhere. When the extension is updated, your last position waits in the tab's `sessionStorage` until you reload the page.

Up to 1000 VODs are kept. Past that, the oldest ones are deleted. You can change the limit in the [settings](settings.md).
