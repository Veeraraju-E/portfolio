# Journal

The plain-HTML journal behind `blogs/journal/` on the site. It is also the format every blog post in `blogs/` follows: the posts link this folder's `journal.css`.

Open `index.html` in a browser to begin.

To create a day, copy `entries/entry-template.html` to a date-named file such as `entries/2026-10-05.html`, update its title and content, then add one plain row to `index.html`:

```html
<p><a href="entries/2026-10-05.html">10/05/2026: Topic</a></p>
```

The stylesheet only selects the Menlo terminal font (Ghostty's default font on macOS) and paints `assets/bg.png` faintly behind the page. To change the background, replace that image or edit the `url(...)` in `journal.css`.

All ordinary HTML works without a framework. Math is rendered by MathJax, loaded from the jsDelivr CDN, so a page containing math needs an internet connection. Inline math uses `\( x^2 \)`; display math uses `\[ x^2 \]`.
