# Put the game online

The game deploys to [Render](https://render.com) from a GitHub repository, using the
settings in `render.yaml`. You need a GitHub account and a Render account.

Before you start, set `region` in `render.yaml` to the place nearest your players. It
cannot be changed after the first deploy.

## 1. Put the code on GitHub

Run these in the project folder, one at a time.

```powershell
gh auth login
```

```powershell
git init -b main
```

This keeps your real email address out of the commits:

```powershell
git config user.email "$(gh api user --jq .login)@users.noreply.github.com"
```

```powershell
git add .
```

```powershell
git commit -m "Online multiplayer chess"
```

```powershell
gh repo create chess-online --private --source . --push
```

## 2. Deploy on Render

1. Sign in to the [Render Dashboard](https://dashboard.render.com).
2. Choose **New > Blueprint** and connect the `chess-online` repository.
3. Give it a name, check that it lists one free web service, and choose **Deploy Blueprint**.
4. When the service is live, open its `onrender.com` address.

## 3. Check it

Open the address on your computer, create an invite link, and open the link on your phone
with Wi-Fi turned off. Play a few moves.

## Good to know

- **Sleeping:** a free server sleeps after 15 minutes without traffic, and the next visitor
  waits about a minute. Sleeping, like any restart, clears all games. An open game page
  keeps it awake. For a server that stays on, use a paid `plan` in `render.yaml`.
- **Updates:** every push to `main` deploys again and ends the games in progress.
- **One server only:** do not raise `numInstances`. Players on different servers could not
  find each other. Growing past one server needs a shared store such as Redis.

## Other hosts

Any host that keeps one Node process running and allows WebSockets will do. Use the same
build and start commands, and the Node version in `.node-version`. The server listens on
the port in `PORT`.
