# WatchPulse

A personal series and movie tracker: Explore titles on your streaming services, sort them into lists, tick off seasons, and see what is coming in the next 12 months.

- Plain HTML, CSS and JavaScript modules. No build step and no outside scripts.
- Data: saved in the browser (IndexedDB, with a copy in localStorage), synced between devices through a secret GitHub Gist when a token is added in Settings.
- TMDB key, GitHub token and IPTV playlist titles stay on each device and are never part of this code.
- Installable as an app (manifest and offline worker included).

This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability is provided by JustWatch through TMDB.
