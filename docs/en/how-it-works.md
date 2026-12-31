# How it works

[← README](../../README.en.md) · [Installation](../../README.en.md#installation) · **How it works** · [History and data](history-and-data.md) · [Settings](settings.md) · [Türkçe](../nasil-calisir.md)

The extension runs on `kick.com/<channel>/videos/<id>` pages.

## Saving

Your position is saved every 5 seconds. It is also saved when you:

- pause the video
- skip forward or back
- close the tab
- go to another page

Saving continues while the video plays in Kick's mini player.

## Going back to where you left off

When you open a VOD again, the video jumps to the saved position and a **“Resumed where you left off: 1:23:45”** notification appears at the bottom. Its **Start over** button takes the video back to the beginning.

The video doesn't jump in two cases:

- **You watched very little:** less than 15 seconds.
- **You finished it:** with less than 1 minute left, the VOD counts as “Watched”. For short VODs, that limit is the last 10% of the video.

You can change these times in the [settings](settings.md).

## A quick look doesn't erase your position

If you open a VOD from a `?t=` link, or with automatic resume turned off, the new spot replaces the saved one only after you watch there for 1 minute. The old spot is remembered too, and a button in the notification takes you back to it.

## The same VOD in two tabs

A tab left in the background doesn't overwrite what the front tab saves. An entry you remove from your history doesn't come back on its own either.

## Sound

A VOD is unmuted automatically when it opens.

- **If the sound doesn't come on right away:** browsers block sound until you interact with the page, for example when a VOD opens in a new tab. It turns on at your first click or key press.
- **If you mute it yourself:** the extension leaves the sound alone, in other VODs too, until you reload the page.

You can turn this off in the [settings](settings.md).

## When the extension is updated

Any open Kick tab tells you so. Reload the page and it picks up where you left off.
