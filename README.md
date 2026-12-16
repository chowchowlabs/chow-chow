# Chow Chow website

[Visit Chow Chow](https://chowchowlabs.github.io/chow-chow/) to try a sample lunch entry and explore the food journal. The demo runs in your browser and keeps your choices on the page.

## Preview locally

From the repository root, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory website` and open [the local site](http://127.0.0.1:8080/).

## Publish

Edit [website/](website/). When changes to that directory reach `main`, [GitHub Actions](.github/workflows/pages.yml) publishes its contents to GitHub Pages. Use relative asset paths so the site works under `/chow-chow/`.

See the [website license](LICENSE) and [credits](THIRD_PARTY_NOTICES.md).
