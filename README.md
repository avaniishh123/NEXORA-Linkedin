# NEXORA AI on Netlify, with "Sign in with LinkedIn"

## What's in this folder
| Path | What it does |
|---|---|
| `site/index.html` | The NEXORA app with the new design and 3D. One line in it, `<meta name="nexora-auth" content="linkedin">`, switches sign-in to LinkedIn. |
| `netlify/functions/auth-start.mjs` | `GET /auth/linkedin`. Makes a random `state` and `nonce`, saves them in a signed 10-minute cookie and sends the visitor to LinkedIn. |
| `netlify/functions/auth-callback.mjs` | `GET /auth/linkedin/callback`. Checks `state`, exchanges the code for tokens using your client secret, checks the ID token (issuer, audience, expiry, nonce), reads the profile and starts a 7-day session. |
| `netlify/functions/auth-me.mjs` | `GET /api/me`. Returns who is signed in and their data key. |
| `netlify/functions/auth-logout.mjs` | `POST /auth/logout`. Ends the session. Requests from other sites are refused. |
| `netlify/lib/session.mjs` | Shared helpers: signed cookies, settings and data keys. |
| `netlify.toml` | Build settings and security headers. |
| `.env.example` | The five settings to add in Netlify. |

There are no packages to install. The functions use Node's built-in `crypto` and `fetch`.

## 1. Create the LinkedIn app
1. Go to https://www.linkedin.com/developers/apps and choose **Create app**. You need a LinkedIn Company Page to link it to (you can make one for free).
2. On the **Products** tab, request **Sign In with LinkedIn using OpenID Connect**. Approval is normally instant.
3. On the **Auth** tab, under **Authorized redirect URLs for your app**, add:
   - `https://YOUR-SITE.netlify.app/auth/linkedin/callback`
   - and, for testing on your computer, `http://localhost:8888/auth/linkedin/callback`
4. Copy the **Client ID** and **Primary Client Secret** from the Auth tab.

## 2. Deploy to Netlify
1. Put this folder in a GitHub repository, or drag it into Netlify. In Netlify: **Add new site > Import an existing project**.
2. Build settings are read from `netlify.toml`, so leave the build command empty.
3. In **Site configuration > Environment variables**, add these five (scope: Functions):
   - `LINKEDIN_CLIENT_ID`
   - `LINKEDIN_CLIENT_SECRET`
   - `LINKEDIN_REDIRECT_URI`: exactly the https URL you added in LinkedIn
   - `SESSION_SECRET`: a random string of 32+ characters
   - `DATA_KEY_SECRET`: another random string of 32+ characters. **Never change this one after launch**, or people's saved data can't be opened.

   To make a random string, run `openssl rand -base64 48` in a terminal, or use a password manager's generator.
4. Choose **Deploys > Trigger deploy**, because environment variables only apply to new deploys.
5. Open your site and click **Sign in with LinkedIn**.

## 3. Test on your computer (optional)
1. Install the Netlify CLI: `npm install -g netlify-cli`
2. Copy `.env.example` to `.env`, fill it in, and set `LINKEDIN_REDIRECT_URI=http://localhost:8888/auth/linkedin/callback`
3. Run `netlify dev` in this folder, then open http://localhost:8888

## If sign-in fails
| Message on the sign-in screen | Usual cause |
|---|---|
| "LinkedIn sign-in isn't set up on this site yet." | A setting is missing. Check the five settings and redeploy. |
| LinkedIn shows "The redirect_uri does not match" | `LINKEDIN_REDIRECT_URI` must match the LinkedIn Auth tab exactly, including https and with no trailing slash. |
| "That sign-in link expired…" | More than 10 minutes passed, or sign-in started in another browser. Try again. |
| "LinkedIn couldn't confirm the sign-in." | Wrong client secret, or the OpenID Connect product isn't added. See Netlify's Functions logs. |

## Good to know
- Your NEXORA data (profile, people, CRM) is encrypted and saved **in the browser the person uses**, the same as before. Signing in with LinkedIn on a new device opens an empty workspace there. To sync across devices, the next step is a server-side store such as Netlify Blobs.
- AI writing, Connect Agent's web search and event search only work inside Claude. On Netlify, notes fall back to the built-in templates. To use AI here, add a server function with your own AI provider key, and keep the key on the server.
- Daily discovery and its alerts are a scheduled task in the owner's Claude account. They aren't part of this site.
- Sessions last 7 days and aren't stored on the server. Signing out clears the cookie in that browser. To sign everyone out at once, change `SESSION_SECRET` and redeploy.
