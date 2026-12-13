# Document Vault PWA

A modern, installable document-vault website. Every user creates an account and gets private folders and documents. Single-file HTML documents run fullscreen in a sandboxed viewer; PDF, image, text, audio, and video files preview fullscreen; other files download for opening in a device app.

## Files

- `index.html` — page structure
- `styles.css` — modern responsive theme
- `app.js` — account, folder, document, upload, and viewer logic
- `config.js` — Supabase URL and publishable key
- `manifest.webmanifest` — PWA installation details
- `sw.js` — service worker; caches only the app shell
- `icons/icon-192.png` and `icons/icon-512.png` — PWA icons

Keep the folder structure exactly as it is when hosting.

## 1. Supabase project status

The Supabase project for this packet has already been created and configured:

- Project: **Document Vault** (Free)
- Region: **South Asia (Mumbai) / ap-south-1**
- Database tables, Row Level Security, private `documents` bucket, and Storage policies are already applied.
- `config.js` already contains the project URL and browser-safe publishable key.
- Never put the **secret key** or **service-role key** in this website.

The SQL in the next section is kept as a reference/backup. You do not need to run it again for this project.

## 2. Database, bucket, and security SQL

```sql
create extension if not exists pgcrypto;

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid not null references public.folders(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 255),
  storage_path text not null unique,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 52428800),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists folders_user_created_idx
  on public.folders (user_id, created_at desc);

create index if not exists documents_user_folder_created_idx
  on public.documents (user_id, folder_id, created_at desc);

alter table public.folders enable row level security;
alter table public.documents enable row level security;

drop policy if exists "Users can read own folders" on public.folders;
create policy "Users can read own folders"
  on public.folders for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create own folders" on public.folders;
create policy "Users can create own folders"
  on public.folders for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own folders" on public.folders;
create policy "Users can update own folders"
  on public.folders for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own folders" on public.folders;
create policy "Users can delete own folders"
  on public.folders for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can read own documents" on public.documents;
create policy "Users can read own documents"
  on public.documents for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create own documents" on public.documents;
create policy "Users can create own documents"
  on public.documents for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.folders
      where folders.id = documents.folder_id
        and folders.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update own documents" on public.documents;
create policy "Users can update own documents"
  on public.documents for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.folders
      where folders.id = documents.folder_id
        and folders.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own documents" on public.documents;
create policy "Users can delete own documents"
  on public.documents for delete
  to authenticated
  using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 52428800)
on conflict (id) do update
set public = false,
    file_size_limit = 52428800;

drop policy if exists "Users can read own document files" on storage.objects;
create policy "Users can read own document files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own document files" on storage.objects;
create policy "Users can upload own document files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own document files" on storage.objects;
create policy "Users can update own document files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own document files" on storage.objects;
create policy "Users can delete own document files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
```

Storage paths created by the website use this format:

```text
{user_id}/{folder_id}/{document_id}-{safe_filename}
```

The first path segment is checked by Storage policies, so one signed-in user cannot read, upload into, update, or delete another user's file path.

## 3. Supabase config

`config.js` is already filled with this project's URL and publishable key. Do not replace it unless you move to a different Supabase project.

The publishable/anon key is designed for browser use when Row Level Security and Storage policies are enabled. The secret/service-role key bypasses those protections and must never be included.

## 4. Configure Auth redirect URLs

In Supabase, open **Authentication → URL Configuration**:

1. Set **Site URL** to the final hosted website URL.
2. Add the same URL to **Redirect URLs**.
3. If testing locally, also add your local URL, for example `http://localhost:8000/`.

This is needed for email confirmation and password-reset links to return to the website.

Email confirmation can be left on for a public website. If it is on, a new user must confirm their email before signing in.

## 5. Host the website

Host the complete `document-vault-pwa` folder on any static HTTPS host, such as Vercel, Netlify, Cloudflare Pages, or GitHub Pages.

Important:

- `index.html` must be at the hosted root.
- Keep `icons/` beside `index.html`.
- PWA installation and the service worker require HTTPS, except on `localhost`.
- After changing `config.js`, redeploy the site.
- If an old version appears after an update, refresh once or clear the site's browser storage. The service worker uses a versioned app-shell cache.

### Local test

From inside this folder:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`. Do not test by double-clicking `index.html`, because modules, Auth redirects, and service workers need an HTTP/HTTPS origin.

## 6. How documents open

- **HTML / HTM:** runs as a real page in a fullscreen sandboxed iframe. Buttons, design, and JavaScript work. The iframe deliberately does **not** use `allow-same-origin`, so uploaded HTML cannot access the Document Vault account/session or other documents.
- **HTML local storage:** many single-file pages use `localStorage` or `sessionStorage`. The viewer injects an in-memory storage shim before the page scripts run so those pages do not crash in the sandbox. Values last only while that viewer page is open; they are not saved permanently.
- **External resources:** an HTML file that loads fonts, scripts, images, or data from the internet still needs an internet connection and those external services must allow loading.
- **Separate CSS/JS/images:** relative files beside an uploaded HTML file are not bundled with it. Upload truly single-file HTML for the intended experience.
- **PDF, image, text, audio, video:** fullscreen preview.
- **Word, Excel, PowerPoint, ZIP, and other formats:** download/open fallback, because browsers cannot reliably preview every format.

## 7. Limits and free-plan notes

- Maximum file size in this packet and bucket setup: **50 MB per file**.
- Supabase free-plan storage is shared by all users of the project. Check current Supabase limits before inviting many users or uploading large documents.
- A Supabase free project can pause after a period of low/no database activity. Restore it from the Supabase dashboard if that happens; a paid plan avoids inactivity pausing.
- The service worker caches only the website shell. It never caches Auth, database, Storage, signed-url, or document responses, so private documents are not stored in the PWA cache.

## 8. Live test checklist

After Supabase config and hosting are complete, test with two different accounts:

1. Create account, confirm email if required, sign in, refresh, and confirm the session remains.
2. Create, rename, search, open, and delete an empty folder.
3. Upload a single-file HTML page and confirm it runs fullscreen with working buttons/JavaScript.
4. Upload PDF, image, text, audio, and video files and check previews.
5. Upload a Word/ZIP file and check the download fallback.
6. Rename, download, search, and delete a document.
7. Delete a folder containing documents and confirm its files are removed.
8. Sign in as the second account and confirm the first account's folders/documents are not visible.
9. Test password reset from the hosted URL.
10. On Android Chrome, check the install prompt/menu and open the installed PWA.
