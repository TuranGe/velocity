# Discord sign-in

Optional. Without it, people sign in with email and password, and the Discord button says that it isn't set up.

## 1. Create the application

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.
2. Under **OAuth2**, copy the **Client ID** and the **Client Secret**.
3. Under **Redirects**, add the addresses you use:
   - `http://localhost:5173/auth/discord` for development
   - `https://<your domain>/auth/discord` for production

## 2. Configure the backend

Locally in `backend/.env`, online in the Vercel project settings:

```
DISCORD_CLIENT_ID=your_client_id
DISCORD_CLIENT_SECRET=your_client_secret
```

The redirect defaults to `/auth/discord` on your own domain. Set `DISCORD_REDIRECT` only if it has to differ. The frontend needs no settings, and the secret never reaches the browser.

## How it works

1. The backend creates a random, one-time `state`, and ties it to the browser with a cookie that scripts can't read.
2. Discord sends the person back to `/auth/discord` with a code.
3. The backend checks the `state`, trades the code for the profile at Discord, and only then starts a session.

An account with the same email is never taken over. Its owner signs in with the password first and then connects Discord from the profile page.

## Problems

| Message | Reason |
|---|---|
| Discord sign-in is not set up on this server | `DISCORD_CLIENT_ID` or `DISCORD_CLIENT_SECRET` is missing. Restart the backend after adding them. |
| Invalid OAuth2 redirect_uri (on Discord's page) | The redirect in the portal differs from the one in use, even by a slash or `http`/`https`. |
| This sign-in link has expired | More than 10 minutes passed, the page was reloaded, or the flow began on another address. Start again. |
| Discord could not confirm this sign-in | The client secret is wrong, or Discord was not reachable. |
| This email already has an account | Sign in with the password, then connect Discord from the profile. |
