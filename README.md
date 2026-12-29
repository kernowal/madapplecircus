# Mad Apple Circus website

The website for [madapplecircus.com](https://madapplecircus.com). It's plain HTML, CSS and JavaScript, hosted on GitHub Pages.

## Run it locally

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) (the version used for live builds is in `.nvmrc`). On Windows, use Git Bash, because the build is a bash script.

Get the code (first time only):

```bash
git clone https://github.com/kernowal/madapplecircus.git
```

```bash
cd madapplecircus
```

Install the build tool:

```bash
npm ci
```

Build the site into `dist/`, the same way GitHub does:

```bash
npm run build
```

Start a local server:

```bash
npx http-server dist -c-1 -o
```

The site opens at <http://localhost:8080>. Press Ctrl+C to stop the server.

After changing any code, run `npm run build` again and refresh the page. `-c-1` stops the browser showing an old copy.

### Test a branch before merging

```bash
git fetch origin
```

```bash
git checkout BRANCH-NAME
```

```bash
git pull
```

Then install, build and start the server as above.

### The contact form won't send locally

This is expected: the form only accepts messages from madapplecircus.com, and the CAPTCHA may show an error on `localhost`. Pressing Send should show an error and keep what you typed. Test sending on the live site.

## Going live

Pushing or merging to `master` builds the site and puts it live (`.github/workflows/deploy.yml`). Pull requests are built as a check, but not put live. In the repository's Pages settings, Source must be set to "GitHub Actions".

Edit the source files, not `dist/`, which is rebuilt each time and isn't saved in Git.

GitHub also checks every Monday for broken links (`.github/workflows/link-check.yml`). It switches this off after 60 days without any changes to the repository. To switch it back on, open Actions > Link Check and press "Enable workflow".

## Gigs

The gig list comes from Bandsintown, through the same Cloudflare Worker as the contact form (`/gigs`). Add or change gigs in Bandsintown for Artists and the site updates within about 15 minutes.

## Contact form

Website form → Cloudflare Worker (checks the CAPTCHA) → Google Apps Script (emails the band)

The code for the last two is kept here for reference. **Changing these files doesn't update the live versions**: paste the new code into Cloudflare or Apps Script and deploy it there.

| File | Runs in | Private settings |
|---|---|---|
| `cloudflare/contact-worker.js` | Cloudflare Worker `mac-contact` | `TURNSTILE_SECRET`, `AUTH_KEY`, `BANDSINTOWN_KEY` |
| `apps-script/Code.gs` | The band's Google account | `AUTH_KEY` |

`AUTH_KEY` must be the same in both places. This repository is public, so never put the private values in it.

When updating the Apps Script, edit the existing deployment and choose "New version". A new deployment gets a different address, which the Worker won't use.
