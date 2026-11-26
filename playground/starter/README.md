# 🐱 CatShop Mini

A tiny web shop with **zero dependencies**. It's your practice project for the DevOps Quest 🧪 Playground.

## Run it

```bash
npm test     # 4 tests, uses Node's built-in test runner
npm start    # http://localhost:3000
```

| Route        | What it does                                                            |
|--------------|-------------------------------------------------------------------------|
| `/`          | The shop page                                                           |
| `/api/toys`  | The toys as JSON                                                        |
| `/health`    | `{"status":"ok","version":"..."}`, used by health checks and the Playground |

Settings come from environment variables:

- `PORT` (default `3000`): cloud platforms set this for you.
- `APP_VERSION` (default `dev`): your pipeline should set this to the Git commit SHA.

## Your mission

There's no Dockerfile and no pipeline yet. That's your job:

1. Push this to a **public** GitHub repo.
2. Write a `Dockerfile` (non-root user, `APP_VERSION` build arg).
3. Add GitHub Actions CI: run the tests on every push and pull request.
4. Build and push an image tagged with the commit SHA.
5. Deploy it to the cloud automatically on every push to `main`.
6. Prove it: `/health` on your live URL shows the latest commit SHA.

The Playground checks your work for real, using the GitHub API and your live URL.
