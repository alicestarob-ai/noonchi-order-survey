# Noonchi order form

A Netlify-ready wholesale order form based on the supplied PDF. Online orders are saved in Netlify Blobs and can be viewed in a password-protected dashboard or downloaded as CSV.

## Publish on Netlify

### Easiest method: GitHub

1. Put this complete folder in a GitHub repository.
2. In Netlify, choose **Add new project** → **Import an existing project**.
3. Select the GitHub repository.
4. Netlify will read `netlify.toml` automatically. Leave the build command empty and publish.
5. In **Project configuration** → **Environment variables**, add:

   - Key: `ADMIN_PASSWORD`
   - Value: a strong private password

6. Trigger a new deploy after saving the variable.

Your public form will be at your main Netlify URL. The private dashboard will be at `/admin`.

When the dashboard asks you to sign in, the username can be anything. Use the password you saved as `ADMIN_PASSWORD`.

### Netlify CLI method

Install dependencies and sign in:

```bash
npm install
npx netlify login
npx netlify init
```

Add `ADMIN_PASSWORD` in the Netlify dashboard, then deploy:

```bash
npx netlify deploy --prod
```

## Preview locally

The original SQLite preview remains available and does not require Netlify:

```bash
ADMIN_PASSWORD="choose-a-private-password" npm start
```

- Form: `http://localhost:3000`
- Dashboard: `http://localhost:3000/admin`

To test the Netlify Functions and Blobs workflow locally after linking a Netlify project:

```bash
ADMIN_PASSWORD="choose-a-private-password" npm run dev
```

## Backups and exports

- Download all order lines from the dashboard using **Download CSV**.
- Online orders are stored in the `noonchi-orders` Netlify Blobs store.
- Individual stored orders can also be viewed and downloaded from the Blobs page in Netlify.

## Important production note

Netlify supplies HTTPS automatically. Keep `ADMIN_PASSWORD` private and periodically download a CSV backup.
