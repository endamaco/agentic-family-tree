# Put the archive online, for the family only

**[In italiano](sito-online.md)**

The single file is enough for most families. This is for when you want relatives to open the archive from any phone and always find the latest version. It is optional, and the file keeps working as before.

- Relatives sign in with their Google account. **You approve each person**, and you can remove them at any time.
- Nothing is visible before the sign-in: not the names, not the pictures, not whose archive it is.
- If you like, a **chat** answers questions about the archive with Claude. It costs money, so it has daily limits.
- **The site sends no emails.** When someone asks to come in, you see a notice the next time you open the archive. You tell them yourself when they are approved.

## What you need

- A computer that is always on, with Linux and [Docker](https://docs.docker.com/engine/install/): a small rented server, or a Raspberry Pi 4 or 5 at home. 1 GB of memory is enough.
- A web address, such as `family.example.com`, that points to that computer.
- A Google account. For the chat, also a Claude API key.

It takes about an hour. An agent can guide you: ask it to read this page. **Write the keys only in the file `deploy/.env` on the server.** Never in Git, and never in a chat with the agent.

## 1. Sign-in with Google

1. [Create a project](https://console.cloud.google.com/projectcreate).
2. In the [overview](https://console.cloud.google.com/auth/overview), choose a name and the audience **External**. Do not add a logo: it would start a review.
3. In [Audience](https://console.cloud.google.com/auth/audience), press **Publish app**. Anyone can then try to sign in, but only the people you approve see the archive.
4. In [Clients](https://console.cloud.google.com/auth/clients), create one of the type **Web application**. Under “Authorized redirect URIs” write exactly:

   `https://family.example.com/google/return`
5. Keep the page open: you need the **client ID** and the **client secret**.

## 2. A key for the chat (optional)

Without a key the site works and the chat stays off.

1. Create a key in the [Claude Console](https://platform.claude.com/settings/keys).
2. Set a monthly spending limit [there too](https://platform.claude.com/settings/limits). It is the last protection, above all because the site's own limits do not apply to you.

## 3. On the server

The server needs to read your private repository. On GitHub, open the repository's **Settings → Deploy keys** and add a key **without** write access ([how to](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys#deploy-keys)). Then:

```
git clone git@github.com:YOU/my-family.git
cd my-family
cp deploy/env.example deploy/.env
nano deploy/.env
cd deploy
docker compose up -d --build
```

| Line | What to write |
|---|---|
| `DOMAIN` | your web address, without `https://` |
| `ADMIN_EMAIL` | your Google address: you look after the site |
| `GOOGLE_ID`, `GOOGLE_SECRET` | from step 1 |
| `ANTHROPIC_API_KEY` | from step 2, or nothing |
| `TZ` | your time zone, such as `America/New_York` |

Ports 80 and 443 must be open to the internet. The certificate for `https` arrives by itself.

**You already have a web server, or you do not want to open ports at home.** Start only the archive with `docker compose up -d --build archive`, and point your web server or a tunnel (Cloudflare Tunnel, Tailscale Funnel) to `http://localhost:3100`. If the address is shared with something else, set `BASE_URL=https://example.com/archive`, keep the path when you forward, and register `https://example.com/archive/google/return` with Google.

## 4. Try it

From a phone, **without your home Wi-Fi**:

1. `https://family.example.com/data.js` answers “Please sign in again”. If you see names, stop and turn the site off with `docker compose down`.
2. `https://family.example.com` asks you to sign in. Use the address in `ADMIN_EMAIL`.
3. Open the circle at the top right, then **Panel**, and link yourself to your card.
4. Ask a relative to sign in. Open the archive again: you see “One person asks to come in”. Approve them, then tell them.

## 5. Updates

After you push a change to your repository, run on the server:

```
deploy/update.sh
```

It takes the new version, builds it and starts it. If it does not start, the version before comes back and you see a notice in the site. To have it done every ten minutes, run `crontab -e` and add this line with your own path:

```
*/10 * * * * /home/you/my-family/deploy/update.sh
```

From then on, whoever can push to your repository decides what your relatives see. Turn on two-step sign-in on GitHub.

## What the chat knows about living people

- Relatives can ask about everyone who has died, and about living people only if they are **themselves, their partner, a parent, a child, a brother or a sister**. For this, link them to their card in the panel.
- Of a living person Claude receives name, birth date (if your archive keeps it) and family links, and nothing else.
- The names of the others are taken out before anything leaves the server, also from the question. This is done by a program that compares names, so it is not perfect. A nickname that the archive does not know, or a person described without a name, can slip through. So can a first name written small when it is also a common word, such as “will” or “hope”.
- You can ask about anyone, so your questions can send Claude any living person in the archive.
- Conversations are not saved on the server. Anthropic handles them under the terms of your API account.

Before you turn the chat on, decide whether your relatives would agree. You can switch it off in the panel. The rules are in `server/src/living.js`.

The approved relatives see **the whole site**, with the names of all living people, as in the single file.

## If something goes wrong

```
cd deploy
docker compose logs --tail 50
docker compose up -d --force-recreate      # after a change to .env
```

- **Google says `redirect_uri_mismatch`:** the address in step 1 differs from the real one, even by one letter.
- **No certificate:** the address does not point to this computer yet, or port 80 is closed.

The server's own data (who may come in, their permissions, what was spent) is in a Docker volume. To copy it:

```
docker compose cp archive:/data ./backup
```

The copy holds your relatives' addresses: keep it private, and outside Git.
